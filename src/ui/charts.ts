import { kr, mill, monthLabel } from '../format';
import type { GoalSummary, HistoryPoint } from '../types';

/** Avstand mellom hjelpelinjer som gir 3–6 linjer uansett størrelse på tallene. */
export function niceStep(range: number): number {
  if (!(range > 0) || !Number.isFinite(range)) return 1;
  const raw = range / 5;
  const mag = Math.pow(10, Math.floor(Math.log10(raw)));
  const n = raw / mag;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10) * mag;
}

/** Prognosekurve for det langsiktige målet. */
export function goalChart(G: GoalSummary, targetAge: number): string {
  const W = 720, H = 280, L = 46, R = 14, T = 14, B = 28;
  const rows = G.rows;
  const n = rows.length - 1;
  const max = Math.max(G.T, rows[n]!.pre, 1) * 1.05;
  const x = (i: number): number => L + ((W - L - R) * i) / n;
  const y = (v: number): number => T + (H - T - B) * (1 - v / max);
  const path = (k: 'pre' | 'net'): string => rows.map((r, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(r[k]).toFixed(1)}`).join(' ');
  const step = niceStep(max);

  let s = '';
  for (let v = 0; v <= max; v += step) {
    s += `<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" stroke="var(--line)"/><text x="${L - 8}" y="${y(v) + 4}" text-anchor="end">${(v / 1e6).toLocaleString('nb-NO')} M</text>`;
  }
  rows.forEach((r, i) => {
    if (r.age % 5 === 0) s += `<text x="${x(i)}" y="${H - 8}" text-anchor="middle">${r.age} år</text>`;
  });
  s += `<line x1="${L}" x2="${W - R}" y1="${y(G.T)}" y2="${y(G.T)}" stroke="var(--muted)" stroke-dasharray="5 5"/><text x="${L + 6}" y="${y(G.T) - 6}">Mål ${mill(G.T)}</text>`;
  s += `<path d="${path('net')} L${x(n)} ${y(0)} L${x(0)} ${y(0)} Z" fill="var(--accent)" opacity=".12"/>`;
  s += `<path d="${path('pre')}" fill="none" stroke="var(--ink)" stroke-width="1.5" opacity=".45"/><path d="${path('net')}" fill="none" stroke="var(--accent)" stroke-width="2.5"/>`;
  s += `<line x1="${x(G.N)}" x2="${x(G.N)}" y1="${y(G.R.net)}" y2="${y(0)}" stroke="var(--accent)" stroke-dasharray="2 4"/><circle cx="${x(G.N)}" cy="${y(G.R.net)}" r="5" fill="var(--accent)" stroke="var(--card)" stroke-width="2"/>`;
  s += `<text x="${x(G.N) - 10}" y="${y(G.R.net) - 10}" text-anchor="end" class="hl">${mill(G.R.net)} ved ${targetAge}</text>`;

  return `<svg viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="Prognose for porteføljen etter alder">${s}</svg>
<div class="legend"><span><b style="background:var(--accent)"></b>Etter skatt</span><span><b style="background:var(--ink);opacity:.45"></b>Før skatt</span><span><b style="background:var(--muted)"></b>Mål</span></div>`;
}

/** Netto formue per måned. */
export function historyChart(h: HistoryPoint[]): string {
  const W = 720, H = 220, L = 56, R = 14, T = 14, B = 26;
  const n = h.length - 1;
  const vs = h.map((p) => p.net);
  const mx = Math.max(...vs, 0);
  const mn = Math.min(...vs, 0);
  const rg = mx - mn || 1;
  const x = (i: number): number => L + ((W - L - R) * i) / n;
  const y = (v: number): number => T + (H - T - B) * (1 - (v - mn) / rg);

  const step = niceStep(rg);

  let s = '';
  for (let v = Math.ceil(mn / step) * step; v <= mx; v += step) {
    const label = Math.abs(v) >= 1e6 ? (v / 1e6).toLocaleString('nb-NO', { maximumFractionDigits: 1 }) + ' M' : Math.round(v / 1e3).toLocaleString('nb-NO') + ' k';
    s += `<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" stroke="var(--line)"/><text x="${L - 8}" y="${y(v) + 4}" text-anchor="end">${label}</text>`;
  }
  const every = Math.max(1, Math.ceil(h.length / 8));
  h.forEach((p, i) => {
    if (i % every === 0 || i === n) {
      const anchor = i === 0 ? 'start' : i === n ? 'end' : 'middle';
      s += `<text x="${x(i)}" y="${H - 6}" text-anchor="${anchor}">${monthLabel(p.m)}</text>`;
    }
  });
  s += `<path d="${h.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(p.net).toFixed(1)}`).join(' ')}" fill="none" stroke="var(--accent)" stroke-width="2.5"/>`;
  s += h
    .map((p, i) => `<circle cx="${x(i).toFixed(1)}" cy="${y(p.net).toFixed(1)}" r="3.5" fill="var(--accent)" stroke="var(--card)" stroke-width="1.5"><title>${monthLabel(p.m)}: ${kr(p.net)}</title></circle>`)
    .join('');

  return `<svg viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="Netto formue per måned">${s}</svg>`;
}

/** Stablet stolpe med forklaring. */
export function stackBar(items: { label: string; value: number; color: string }[], total: number): string {
  const bar = items.map((it) => `<i style="width:${(total ? (Math.max(0, it.value) / total) * 100 : 0).toFixed(2)}%;background:${it.color}"></i>`).join('');
  return `<div class="stack">${bar}</div>`;
}
