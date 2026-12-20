/**
 * Grafer med Chart.js.
 *
 * Visningene lager HTML som tekst, så en graf beskrives med chartSlot(): den gir et <canvas>
 * og registrerer hvordan grafen skal se ut. Etter hver tegning av siden kaller main.ts
 * mountCharts(), som lager grafene første gang og deretter bare oppdaterer tallene
 * (uten animasjon), slik at de følger med mens du skriver.
 */
import {
  ArcElement,
  BarController,
  BarElement,
  CategoryScale,
  Chart,
  DoughnutController,
  Filler,
  LinearScale,
  LineController,
  LineElement,
  PointElement,
  Tooltip,
  type ChartConfiguration,
  type ScriptableContext,
} from 'chart.js';
import { esc, kr, mill, monthLabel, pc } from '../format';
import type { GoalSummary, HistoryPoint } from '../types';

Chart.register(LineController, LineElement, PointElement, BarController, BarElement, DoughnutController, ArcElement, CategoryScale, LinearScale, Filler, Tooltip);

/* ---------- Tema ---------- */

export interface ChartTheme {
  ink: string;
  muted: string;
  line: string;
  card: string;
  soft: string;
  accent: string;
  accentSoft: string;
  pos: string;
  neg: string;
  font: string;
}

function readTheme(): ChartTheme {
  const cs = getComputedStyle(document.documentElement);
  const v = (name: string, fallback: string): string => cs.getPropertyValue(name).trim() || fallback;
  return {
    ink: v('--ink', '#0b0b0c'),
    muted: v('--muted', '#6f6f76'),
    line: v('--line', '#e4e4e8'),
    card: v('--card', '#ffffff'),
    soft: v('--soft', '#f7f7f8'),
    accent: v('--accent', '#d97a06'),
    accentSoft: v('--accent-soft', '#fdf3d8'),
    pos: v('--pos', '#15803d'),
    neg: v('--neg', '#c2362b'),
    // Hele fontlisten, så systemfonten brukes hvis Manrope ikke er lastet
    font: v('--body', 'system-ui, sans-serif'),
  };
}

/** Gjennomsiktig variant av en hex-farge. */
export function alpha(hex: string, a: number): string {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return hex;
  const n = parseInt(m[1]!, 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${a})`;
}

/** Kort beløp til akser: 1,2 M, 350 k, 900. */
export function short(v: number): string {
  const a = Math.abs(v);
  if (a >= 1e6) return `${(v / 1e6).toLocaleString('nb-NO', { maximumFractionDigits: 1 })} M`;
  if (a >= 1e4) return `${Math.round(v / 1e3).toLocaleString('nb-NO')} k`;
  return Math.round(v).toLocaleString('nb-NO');
}

/** Felles utseende: rolig rutenett, ingen rammer, tydelige verktøytips. */
function base(t: ChartTheme): ChartConfiguration['options'] {
  return {
    responsive: true,
    maintainAspectRatio: false,
    animation: { duration: 700, easing: 'easeOutQuart' },
    interaction: { mode: 'index', intersect: false },
    layout: { padding: { top: 6, right: 6 } },
    plugins: {
      legend: { display: false },
      tooltip: {
        backgroundColor: t.ink,
        titleColor: t.card,
        bodyColor: t.card,
        titleFont: { family: t.font, weight: 700, size: 12 },
        bodyFont: { family: t.font, size: 12 },
        padding: 10,
        cornerRadius: 10,
        boxPadding: 4,
        usePointStyle: true,
        displayColors: false,
      },
    },
  };
}

function axes(t: ChartTheme, yTick: (v: number) => string): Record<string, object> {
  const tick = { color: t.muted, font: { family: t.font, size: 11 } };
  return {
    x: { grid: { display: false }, border: { display: false }, ticks: { ...tick, maxRotation: 0, autoSkipPadding: 14 } },
    y: { grid: { color: t.line, drawTicks: false }, border: { display: false }, ticks: { ...tick, padding: 8, maxTicksLimit: 6, callback: (v: string | number) => yTick(Number(v)) } },
  };
}

/* ---------- Diffuse farger ---------- */

/**
 * Dempede, litt grå toner som skiller seriene fra hverandre uten å rope.
 * De fungerer på både lys og mørk bakgrunn.
 */
export const SOFT = {
  blue: '#7F93BE',
  sage: '#8DB3A2',
  sand: '#D2B48C',
  rose: '#D39A92',
  lilac: '#A79BC8',
  stone: '#A3A3AA',
};

/** Rekkefølge for andeler i smultringer. */
export const SHARE_COLORS = [SOFT.blue, SOFT.sage, SOFT.sand, SOFT.lilac, SOFT.rose, SOFT.stone];

/* ---------- Registrering og montering ---------- */

type Spec = (t: ChartTheme) => ChartConfiguration;
const specs = new Map<string, Spec>();
const live = new Map<string, Chart>();
/** Tallene og fargene grafen sist ble tegnet med, for å hoppe over unødvendige oppdateringer. */
const keys = new Map<string, string>();
/** Når grafen ble laget. */
const born = new Map<string, number>();

function signature(cfg: ChartConfiguration, t: ChartTheme): string {
  return JSON.stringify([cfg.data.labels, cfg.data.datasets.map((d) => [d.data, (d as { backgroundColor?: unknown }).backgroundColor, (d as { borderColor?: unknown }).borderColor]), t.ink, t.card]);
}

/** Kalles før siden tegnes, så bare grafene på gjeldende side blir med. */
export function beginCharts(): void {
  specs.clear();
}

/** Plassholder for en graf. id må være unik på siden og stabil mellom tegninger. */
export function chartSlot(id: string, spec: Spec, opts: { height: number; label: string; mobileHeight?: number }): string {
  specs.set(id, spec);
  const style = `--h:${opts.height}px;--hm:${opts.mobileHeight ?? opts.height}px`;
  return `<div class="chart" style="${style}"><canvas data-chart="${id}" role="img" aria-label="${esc(opts.label)}"></canvas></div>`;
}

/** Lager eller oppdaterer alle grafer på siden. Kalles etter hver tegning og ved temabytte. */
export function mountCharts(): void {
  const t = readTheme();
  Chart.defaults.font.family = t.font;
  const seen = new Set<string>();
  document.querySelectorAll<HTMLCanvasElement>('canvas[data-chart]').forEach((canvas) => {
    const id = canvas.dataset.chart!;
    const spec = specs.get(id);
    if (!spec) return;
    seen.add(id);
    const cfg = spec(t);
    const key = signature(cfg, t);
    const existing = live.get(id);
    if (existing && existing.canvas === canvas && (existing.config as ChartConfiguration).type === cfg.type) {
      // Uendret graf: ingen oppdatering, så en pågående animasjon får gå ferdig
      if (keys.get(id) === key) return;
      keys.set(id, key);
      existing.data = cfg.data;
      existing.options = cfg.options ?? {};
      // Mens du skriver oppdateres grafen uten animasjon. Rett etter at den er laget,
      // får den animere ferdig, ellers kan stolpene og linjene bli stående i startposisjon.
      existing.update(Date.now() - (born.get(id) ?? 0) < 900 ? undefined : 'none');
    } else {
      existing?.destroy();
      live.set(id, new Chart(canvas, cfg));
      keys.set(id, key);
      born.set(id, Date.now());
    }
  });
  (window as unknown as { __okoCharts?: Map<string, Chart> }).__okoCharts = live;
  for (const [id, c] of live) {
    if (!seen.has(id) || !c.canvas.isConnected) {
      c.destroy();
      live.delete(id);
      keys.delete(id);
      born.delete(id);
    }
  }
}

/* ---------- Grafene ---------- */

/** Prognose for det langsiktige målet: etter skatt, før skatt og målet. */
export function goalChart(id: string, G: GoalSummary, targetAge: number): string {
  const labels = G.rows.map((r) => `${r.age} år`);
  const atTarget = (ctx: ScriptableContext<'line'>): number => (ctx.dataIndex === G.N ? 6 : 0);
  return (
    chartSlot(
      id,
      (t) => ({
        type: 'line',
        data: {
          labels,
          datasets: [
            {
              label: 'Etter skatt',
              data: G.rows.map((r) => r.net),
              borderColor: SOFT.blue,
              backgroundColor: alpha(SOFT.blue, 0.14),
              fill: 'origin',
              borderWidth: 2.25,
              tension: 0.3,
              pointRadius: atTarget,
              pointHoverRadius: 5,
              pointBackgroundColor: SOFT.blue,
              pointBorderColor: t.card,
              pointBorderWidth: 2,
            },
            { label: 'Før skatt', data: G.rows.map((r) => r.pre), borderColor: alpha(SOFT.stone, 0.7), borderWidth: 1.5, tension: 0.25, pointRadius: 0, pointHoverRadius: 4, fill: false },
            { label: 'Mål', data: G.rows.map(() => G.T), borderColor: alpha(t.ink, 0.45), borderDash: [4, 4], borderWidth: 1, pointRadius: 0, pointHoverRadius: 0, fill: false },
          ],
        },
        options: {
          ...base(t),
          scales: { ...axes(t, short), y: { ...axes(t, short).y, beginAtZero: true } },
          plugins: {
            ...base(t)!.plugins,
            tooltip: {
              ...base(t)!.plugins!.tooltip,
              filter: (item) => item.datasetIndex !== 2,
              callbacks: {
                title: (items) => `${items[0]!.label}${items[0]!.dataIndex === G.N ? ' · målalder' : ''}`,
                label: (item) => ` ${item.dataset.label}: ${kr(item.parsed.y ?? 0)}`,
                footer: () => `Mål: ${kr(G.T)}`,
              },
            },
          },
        },
      }),
      { height: 290, mobileHeight: 230, label: `Prognose: ${mill(G.R.net)} etter skatt ved ${targetAge} år, mål ${mill(G.T)}` },
    ) +
    `<div class="legend"><span><b class="ln" style="background:${SOFT.blue}"></b>Etter skatt</span><span><b class="ln" style="background:${SOFT.stone}"></b>Før skatt</span><span><b class="dash"></b>Mål ${mill(G.T)}</span><span>Prikken: ${mill(G.R.net)} ved ${targetAge} år</span></div>`
  );
}

/** Netto formue per måned. */
export function historyChart(id: string, h: HistoryPoint[]): string {
  return chartSlot(
    id,
    (t) => ({
      type: 'line',
      data: {
        labels: h.map((p) => monthLabel(p.m)),
        datasets: [
          {
            label: 'Netto formue',
            data: h.map((p) => p.net),
            borderColor: SOFT.blue,
            backgroundColor: alpha(SOFT.blue, 0.14),
            fill: 'origin',
            borderWidth: 2.25,
            tension: 0.3,
            pointRadius: h.length > 18 ? 0 : 3,
            pointHoverRadius: 5,
            pointBackgroundColor: SOFT.blue,
            pointBorderColor: t.card,
            pointBorderWidth: 1.5,
          },
        ],
      },
      options: {
        ...base(t),
        scales: axes(t, short),
        plugins: { ...base(t)!.plugins, tooltip: { ...base(t)!.plugins!.tooltip, callbacks: { label: (i) => ` Netto formue: ${kr(i.parsed.y ?? 0)}` } } },
      },
    }),
    { height: 230, mobileHeight: 200, label: 'Netto formue per måned' },
  );
}

/** Andeler av en helhet som smultring i dempede farger, med egen forklaring ved siden av. */
export function shareChart(id: string, items: { label: string; value: number }[], label: string): string {
  const shown = items.filter((x) => x.value > 0);
  const total = shown.reduce((a, x) => a + x.value, 0);
  const color = (i: number): string => SHARE_COLORS[i % SHARE_COLORS.length]!;
  const legend = shown
    .map((x, i) => `<span><b style="background:${color(i)}"></b>${esc(x.label)}<em>${pc(total ? (x.value / total) * 100 : 0, 0)}</em></span>`)
    .join('');
  const html = chartSlot(
    id,
    (t) => ({
      type: 'doughnut',
      data: {
        labels: shown.map((x) => x.label),
        datasets: [{ data: shown.map((x) => x.value), backgroundColor: shown.map((_, i) => color(i)), borderColor: t.card, borderWidth: 2, hoverOffset: 3 }],
      },
      options: {
        ...base(t),
        interaction: { mode: 'nearest', intersect: true },
        cutout: '72%',
        layout: { padding: 4 },
        plugins: {
          ...base(t)!.plugins,
          tooltip: { ...base(t)!.plugins!.tooltip, callbacks: { label: (i) => ` ${i.label}: ${kr(i.parsed)} (${pc(total ? (i.parsed / total) * 100 : 0, 0)})` } },
        },
      },
    }),
    { height: 160, label },
  );
  return `<div class="share"><div class="share-c">${html}</div><div class="legend col">${legend}</div></div>`;
}

/** Budsjett mot faktisk per post, som liggende stolper. Overskridelser vises i rødt. */
export function budgetChart(id: string, rows: { n: string; bud: number; act: number }[]): string {
  const shown = rows.filter((r) => r.bud > 0 || r.act > 0);
  if (!shown.length) return '<p class="note">Ingen poster med beløp ennå.</p>';
  return chartSlot(
    id,
    (t) => ({
      type: 'bar',
      data: {
        labels: shown.map((r) => r.n),
        datasets: [
          { label: 'Brukt', data: shown.map((r) => r.act), backgroundColor: shown.map((r) => (r.act > r.bud ? SOFT.rose : SOFT.sage)), borderRadius: 4, barPercentage: 0.5, categoryPercentage: 0.9, grouped: false, order: 1 },
          { label: 'Budsjett', data: shown.map((r) => r.bud), backgroundColor: alpha(SOFT.stone, 0.08), borderColor: alpha(SOFT.stone, 0.45), borderWidth: 1, borderRadius: 4, barPercentage: 0.85, categoryPercentage: 0.9, grouped: false, order: 2 },
        ],
      },
      options: {
        ...base(t),
        indexAxis: 'y',
        interaction: { mode: 'index', intersect: false, axis: 'y' },
        scales: {
          x: { grid: { color: t.line, drawTicks: false }, border: { display: false }, ticks: { color: t.muted, font: { family: t.font, size: 11 }, maxTicksLimit: 5, callback: (v: string | number) => short(Number(v)) } },
          y: { grid: { display: false }, border: { display: false }, ticks: { color: t.ink, font: { family: t.font, size: 12 }, autoSkip: false } },
        },
        plugins: {
          ...base(t)!.plugins,
          tooltip: {
            ...base(t)!.plugins!.tooltip,
            callbacks: {
              label: (i) => ` ${i.dataset.label}: ${kr(i.parsed.x ?? 0)}`,
              footer: (items) => {
                const r = shown[items[0]!.dataIndex]!;
                return r.act > r.bud ? `Over med ${kr(r.act - r.bud)}` : `Igjen: ${kr(r.bud - r.act)}`;
              },
            },
          },
        },
      },
    }),
    { height: 34 * shown.length + 30, label: 'Brukt mot budsjett per post' },
  );
}

/** Forbruk per måned mot budsjettet, fra banktransaksjonene. */
export function spendTrendChart(id: string, months: { m: string; spent: number }[], budget: number): string {
  return chartSlot(
    id,
    (t) => ({
      type: 'bar',
      data: {
        labels: months.map((x) => monthLabel(x.m)),
        datasets: [
          { type: 'bar', label: 'Brukt', data: months.map((x) => x.spent), backgroundColor: months.map((x) => (x.spent > budget ? SOFT.rose : SOFT.sage)), borderRadius: 4, maxBarThickness: 40, order: 2 },
          { type: 'line', label: 'Budsjett', data: months.map(() => budget), borderColor: alpha(t.ink, 0.6), borderDash: [4, 4], borderWidth: 1, pointRadius: 0, pointHoverRadius: 0, order: 1 },
        ],
      },
      options: {
        ...base(t),
        scales: { ...axes(t, short), y: { ...axes(t, short).y, beginAtZero: true } },
        plugins: {
          ...base(t)!.plugins,
          tooltip: {
            ...base(t)!.plugins!.tooltip,
            filter: (i) => i.datasetIndex === 0,
            callbacks: {
              label: (i) => ` Brukt: ${kr(i.parsed.y ?? 0)}`,
              footer: (items) => {
                const v = months[items[0]!.dataIndex]!.spent;
                return v > budget ? `${kr(v - budget)} over budsjettet` : `${kr(budget - v)} under budsjettet`;
              },
            },
          },
        },
      },
    }) as ChartConfiguration,
    { height: 240, mobileHeight: 210, label: 'Forbruk per måned mot budsjett' },
  );
}
