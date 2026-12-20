import type { Portfolio, PortfolioRow, State } from '../types';

interface Holding {
  name: string;
  isin: string;
  u: number;
  cost: number;
  est: boolean;
  real: number;
  px: number;
}

/**
 * Regner ut beholdning, GAV, kontanter og gevinst fra Nordnets transaksjonseksport.
 */
export function portfolio(s: State): Portfolio {
  const tx = [...s.tx].sort((a, b) => a.id - b.id);
  const h: Record<string, Holding> = {};
  const o = { cash: 0, real: 0, fees: 0, dep: 0, wd: 0, plat: 0, ins: 0, ret: 0, first: null as string | null, last: null as string | null };

  for (const t of tx) {
    if (t.bal != null) o.cash = t.bal;
    if (!o.first) o.first = t.d;
    o.last = t.d;
    o.fees += t.fee || 0;

    if (t.ty === 'PREMIEINNBETALING' || t.ty === 'INNSKUDD') o.dep += t.amt;
    else if (t.ty === 'UTBETALING' || t.ty === 'UTTAK INTERNET') o.wd += t.amt;
    else if (t.ty === 'PLATTFORMAVGIFT') o.plat -= t.amt;
    else if (t.ty === 'FORSIKRINGSKOSTNAD') o.ins -= t.amt;
    else if (t.ty.startsWith('TILBAKEBET')) o.ret += t.amt;

    if (t.isin && (t.ty === 'KJØPT' || t.ty === 'SALG' || t.ty === 'SOLGT')) {
      const buy = t.ty === 'KJØPT';
      let x = h[t.isin];
      if (!x) {
        // Andeler kjøpt før eksportperioden: anslå åpningsbeholdning fra «Totalt antall»
        const open = Math.max(0, +(buy ? t.tot - t.q : t.tot + t.q).toFixed(4));
        x = h[t.isin] = { name: t.n, isin: t.isin, u: open, cost: open * t.px, est: open > 0, real: 0, px: t.px };
      }
      if (buy) {
        x.cost += -t.amt;
      } else {
        if (x.u > 0) x.cost -= x.cost * Math.min(1, t.q / x.u);
        x.real += t.res || 0;
        o.real += t.res || 0;
      }
      x.u = Math.abs(t.tot) < 0.001 ? 0 : t.tot;
      if (x.u === 0) x.cost = 0;
      x.px = t.px;
    }
  }

  const rows: PortfolioRow[] = Object.values(h)
    .map((x) => {
      const m = s.manual[x.isin];
      const price = m != null ? m : x.px;
      const val = x.u * price;
      return { ...x, price, val, gain: x.u > 0 ? val - x.cost : 0 };
    })
    .sort((a, b) => b.val - a.val || b.real - a.real);

  const funds = rows.reduce((a, x) => a + x.val, 0);
  const unreal = rows.reduce((a, x) => a + x.gain, 0);
  return { ...o, rows, funds, unreal, total: funds + o.cash, cost: o.plat + o.ins + o.fees - o.ret };
}
