const nf0 = new Intl.NumberFormat('nb-NO', { maximumFractionDigits: 0 });

/** Felt som ikke er kronebeløp og derfor ikke skal ha tusenskille. */
export const NO_GROUPING = /goal\.(born|age|ret|growth|infl|tax)$|cats\.\d+\.p$/;

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'mai', 'jun', 'jul', 'aug', 'sep', 'okt', 'nov', 'des'];

export const kr = (n: number | null | undefined): string => nf0.format(Math.round(n || 0)) + ' kr';

export const mill = (n: number): string =>
  (n / 1e6).toLocaleString('nb-NO', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + ' mill';

export const pc = (n: number | null | undefined, digits = 1): string =>
  (n || 0).toLocaleString('nb-NO', { minimumFractionDigits: digits, maximumFractionDigits: digits }) + ' %';

export const n4 = (n: number | null | undefined): string =>
  (n || 0).toLocaleString('nb-NO', { minimumFractionDigits: 2, maximumFractionDigits: 4 });

/** Tolker norsk tallformat: mellomrom som tusenskille, komma som desimaltegn. */
export function parseNum(v: unknown): number {
  const x = parseFloat(String(v).replace(/\s|kr|%/g, '').replace(',', '.'));
  return Number.isFinite(x) ? x : 0;
}

export function esc(s: unknown): string {
  return String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
}

/** 2026-12-20 → 20.12.2026 */
export function date(d: string | null | undefined): string {
  const p = String(d || '').split('-');
  return p.length === 3 ? `${p[2]}.${p[1]}.${p[0]}` : d || '';
}

/** 2026-12 → des 26 */
export function monthLabel(m: string): string {
  const [y, mo] = String(m).split('-');
  return `${MONTHS[Number(mo) - 1] || ''} ${String(y).slice(2)}`;
}

export const signClass = (n: number): string => (n > 0 ? 'pos-t' : n < 0 ? 'neg-t' : '');

/** Verdi slik den vises i et inndatafelt. */
export function inputValue(v: unknown, path = ''): string {
  if (v == null || v === '') return '';
  const n = Number(v);
  if (!Number.isFinite(n)) return String(v);
  // 0 vises som tomt felt med plassholder, så det man skriver ikke havner bak en null
  if (n === 0 && !/goal\./.test(path)) return '';
  if (!NO_GROUPING.test(path) && Math.abs(n) >= 1000) {
    return n.toLocaleString('nb-NO', { maximumFractionDigits: 2 });
  }
  return String(v).replace('.', ',');
}

/**
 * Formaterer et tallfelt mens man skriver (tusenskille og komma)
 * og holder markøren på riktig sted.
 */
export function liveFormat(el: HTMLInputElement): void {
  const v = el.value;
  const pos = el.selectionStart ?? v.length;
  const before = v.slice(0, pos).replace(/[^\d,.-]/g, '').length;
  const neg = /^\s*-/.test(v);
  const t = v.replace(/[^\d,.]/g, '').replace(/\./g, ',');
  const k = t.indexOf(',');
  let ip = k < 0 ? t : t.slice(0, k);
  const dp = k < 0 ? '' : ',' + t.slice(k + 1).replace(/,/g, '');
  ip = ip.replace(/^0+(?=\d)/, '');
  const out = (neg ? '-' : '') + ip.replace(/\B(?=(\d{3})+(?!\d))/g, '\u00a0') + dp;
  if (out === v) return;
  el.value = out;
  let c = 0;
  let i = 0;
  while (i < out.length && c < before) {
    if (/[\d,-]/.test(out[i]!)) c++;
    i++;
  }
  try {
    el.setSelectionRange(i, i);
  } catch {
    /* noen felttyper støtter ikke markørposisjon */
  }
}
