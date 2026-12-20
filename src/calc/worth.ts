import type { AccountKind, Portfolio, State, WorthSummary } from '../types';
import { KINDS, rateFor, taxableGain, taxOnWithdrawal } from './tax';

export interface ResolvedAccount {
  acct: string;
  name: string;
  kind: AccountKind;
  /** Typen er gjettet eller standard, ikke valgt av brukeren */
  guessed: boolean;
  /** Hvor typen kommer fra: valgt av brukeren, gjenkjent i fila, eller standard */
  source: 'user' | 'file' | 'default';
  value: number;
  dep: number;
  /** Innskudd regnet ut fra fila */
  depAuto: number;
  eq: number | null;
  gain: number;
  tax: number;
  rate: number;
}

/** Kort, maskert kontonummer, f.eks. «•• 4821». */
export const maskAcct = (acct: string): string => (acct ? `•• ${acct.replace(/\D/g, '').slice(-4) || acct.slice(-4)}` : '');

const shortKind = (k: AccountKind): string => (k === 'Annet' ? 'Konto' : k);

/** Nordnet-kontoene fra CSV-fila med valgt type, innskudd og skatt. */
export function nordnetAccounts(s: State, P: Portfolio): ResolvedAccount[] {
  return P.accounts.map((a) => {
    const cfg = s.nordnet[a.acct || '_'];
    const kind = cfg?.t ?? a.guess ?? 'ASK';
    const dep = cfg?.dep ?? a.dep;
    const eq = cfg?.eq ?? null;
    const x = { kind, value: a.total, dep, unreal: a.unreal, eq, stockRate: s.goal.tax };
    return {
      acct: a.acct,
      name: cfg?.n?.trim() || `${shortKind(kind)} ${maskAcct(a.acct)}`.trim() || 'Nordnet',
      kind,
      guessed: !cfg?.t,
      source: cfg?.t ? 'user' : a.guess ? 'file' : 'default',
      value: a.total,
      dep,
      depAuto: a.dep,
      eq,
      gain: taxableGain(x),
      tax: taxOnWithdrawal(x),
      rate: rateFor(kind, eq, s.goal.tax),
    };
  });
}

export const kindLabel = (k: AccountKind): string => KINDS.find(([v]) => v === k)?.[1] ?? k;

export function worth(s: State, P: Portfolio): WorthSummary {
  const w = s.worth;
  const o = { bank: 0, ask: 0, dep: 0, tax: 0, hv: 0, hl: 0, d: 0, nn: 0, pens: 0 };
  for (const x of w.assets) o.bank += x.v || 0;
  for (const a of nordnetAccounts(s, P)) {
    if (a.kind === 'IPS') o.pens += a.value;
    else o.nn += a.value;
    o.tax += a.tax;
  }
  for (const x of w.ask) {
    const kind = x.t ?? 'ASK';
    if (kind === 'IPS') o.pens += x.v || 0;
    else o.ask += x.v || 0;
    o.dep += x.dep || 0;
    o.tax += taxOnWithdrawal({ kind, value: x.v || 0, dep: x.dep || 0, eq: x.eq, stockRate: s.goal.tax });
  }
  for (const x of w.home) {
    o.hv += x.v || 0;
    o.hl += x.l || 0;
  }
  for (const x of w.debts) o.d += x.v || 0;

  // Pensjon (IPS) er låst til pensjonsalder og regnes ikke som likvid
  const liq = o.nn + o.bank + o.ask;
  const a = liq + o.pens + o.hv;
  const debt = o.hl + o.d;
  const net = a - debt;
  return { ...o, liq, a, debt, net, netTax: net - o.tax, eq: o.hv - o.hl };
}

/** Lagrer ett punkt per måned med netto formue. Kalles ved hver lagring. */
export function snapshot(s: State, W: WorthSummary): void {
  if (!W.a && !W.debt) return;
  const m = new Date().toISOString().slice(0, 7);
  const pt = { m, net: Math.round(W.net), liq: Math.round(W.liq), hv: Math.round(W.hv), debt: Math.round(W.debt) };
  const h = s.hist;
  const last = h[h.length - 1];
  if (last && last.m === m) h[h.length - 1] = pt;
  else {
    h.push(pt);
    h.sort((a, b) => (a.m < b.m ? -1 : 1));
  }
}
