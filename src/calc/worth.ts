import type { Portfolio, State, WorthSummary } from '../types';

export function worth(s: State, P: Portfolio): WorthSummary {
  const w = s.worth;
  const t = s.goal.tax / 100;
  const o = { bank: 0, ask: 0, dep: 0, tax: 0, hv: 0, hl: 0, d: 0 };
  for (const x of w.assets) o.bank += x.v || 0;
  for (const x of w.ask) {
    o.ask += x.v || 0;
    o.dep += x.dep || 0;
    o.tax += Math.max(0, (x.v || 0) - (x.dep || 0)) * t;
  }
  for (const x of w.home) {
    o.hv += x.v || 0;
    o.hl += x.l || 0;
  }
  for (const x of w.debts) o.d += x.v || 0;

  const liq = P.total + o.bank + o.ask;
  const a = liq + o.hv;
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
