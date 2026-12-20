import type { AccountPortfolio, Portfolio, PortfolioRow, State, Tx } from '../types';
import { guessKind } from './tax';

interface Holding {
  name: string;
  isin: string;
  u: number;
  cost: number;
  est: boolean;
  real: number;
  px: number;
}

type Single = Omit<Portfolio, 'accounts'>;

/** Regner ut beholdning, GAV, kontanter og gevinst for én konto. */
function single(txs: Tx[], manual: State['manual']): Single {
  const tx = [...txs].sort((a, b) => a.id - b.id);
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
      const m = manual[x.isin];
      const price = m != null ? m : x.px;
      const val = x.u * price;
      return { ...x, price, val, gain: x.u > 0 ? val - x.cost : 0 };
    })
    .sort((a, b) => b.val - a.val || b.real - a.real);

  const funds = rows.reduce((a, x) => a + x.val, 0);
  const unreal = rows.reduce((a, x) => a + x.gain, 0);
  return { ...o, rows, funds, unreal, total: funds + o.cash, cost: o.plat + o.ins + o.fees - o.ret };
}

/**
 * Regner ut porteføljen fra Nordnets transaksjonseksport, både per konto og samlet.
 * Saldo og «Totalt antall» i fila gjelder hver konto for seg, så hver konto regnes separat.
 */
export function portfolio(s: State): Portfolio {
  const groups = new Map<string, Tx[]>();
  for (const t of s.tx) {
    const k = t.acct ?? '';
    const g = groups.get(k);
    if (g) g.push(t);
    else groups.set(k, [t]);
  }

  const parts = [...groups.entries()].map(([acct, txs]) => ({ acct, txs, p: single(txs, s.manual) }));
  const accounts: AccountPortfolio[] = parts
    .map(({ acct, txs, p }) => ({
      acct,
      cash: p.cash,
      funds: p.funds,
      total: p.total,
      dep: p.dep + p.wd,
      unreal: p.unreal,
      guess: guessKind(new Set(txs.map((t) => t.ty)), txs.map((t) => `${t.ty} ${t.txt}`).join(' ')),
      count: txs.length,
    }))
    .sort((a, b) => b.total - a.total);

  if (parts.length === 1) return { ...parts[0]!.p, accounts };

  // Samme verdipapir på flere kontoer vises som én linje i porteføljen
  const rows = new Map<string, PortfolioRow>();
  for (const { p } of parts) {
    for (const r of p.rows) {
      const x = rows.get(r.isin);
      if (!x) rows.set(r.isin, { ...r });
      else {
        x.u += r.u;
        x.cost += r.cost;
        x.val += r.val;
        x.gain += r.gain;
        x.real += r.real;
        x.est = x.est || r.est;
      }
    }
  }
  const sum = (k: keyof Single): number => parts.reduce((a, { p }) => a + (p[k] as number), 0);
  const dates = parts.flatMap(({ p }) => [p.first, p.last]).filter((d): d is string => !!d).sort();
  return {
    cash: sum('cash'),
    real: sum('real'),
    fees: sum('fees'),
    dep: sum('dep'),
    wd: sum('wd'),
    plat: sum('plat'),
    ins: sum('ins'),
    ret: sum('ret'),
    first: dates[0] ?? null,
    last: dates[dates.length - 1] ?? null,
    rows: [...rows.values()].sort((a, b) => b.val - a.val || b.real - a.real),
    funds: sum('funds'),
    unreal: sum('unreal'),
    total: sum('total'),
    cost: sum('cost'),
    accounts,
  };
}
