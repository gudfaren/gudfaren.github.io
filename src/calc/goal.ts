import type { BudgetSummary, GoalRow, GoalSummary, Portfolio, State } from '../types';

/**
 * Prognose for det langsiktige målet. Forenklet modell: jevne innskudd gjennom året,
 * skatt på all gevinst ved uttak, uten skjermingsfradrag.
 */
export function goal(s: State, P: Portfolio, B: BudgetSummary): GoalSummary {
  const g = s.goal;
  const start = g.useP ? P.total : g.start;
  // Bare egne innskudd er skattefrie ved uttak; dagens gevinst i porteføljen skal også skattes
  const basis = g.useP ? Math.max(0, Math.min(start, P.dep + P.wd)) : Math.min(g.basis, start);
  const m = g.useB ? B.goalKr : g.monthly;
  const r = g.ret / 100;
  const gr = g.growth / 100;
  const inf = g.infl / 100;
  const t = g.tax / 100;
  const age0 = new Date().getFullYear() - g.born;
  const N = Math.max(1, g.age - age0);
  const T = g.real ? g.target * Math.pow(1 + inf, N) : g.target;

  const rows: GoalRow[] = [{ age: age0, pre: start, dep: basis, k: 0, l: 0, tax: 0, net: 0, real: 0 }];
  const end = Math.max(N + 5, 10);
  for (let k = 1; k <= end; k++) {
    const p = rows[k - 1]!;
    const c = 12 * m * Math.pow(1 + gr, k - 1);
    const u = 12 * Math.pow(1 + gr, k - 1);
    rows.push({
      age: age0 + k,
      c,
      pre: p.pre * (1 + r) + c * (1 + r / 2),
      dep: p.dep + c,
      // k og l er verdien og innskuddene av 1 kr spart per måned; brukes til å finne nødvendig sparing
      k: p.k * (1 + r) + u * (1 + r / 2),
      l: p.l + u,
      tax: 0,
      net: 0,
      real: 0,
    });
  }
  rows.forEach((x, i) => {
    x.tax = Math.max(0, x.pre - x.dep) * t;
    x.net = x.pre - x.tax;
    x.real = x.net / Math.pow(1 + inf, i);
  });

  const R = rows[N]!;
  const need = Math.max(0, (T - (1 - t) * start * Math.pow(1 + r, N) - t * basis) / ((1 - t) * R.k + t * R.l));
  return { rows, N, T, R, need, m, start, basis, gap: R.net - T, now: T ? start / T : 0, age0 };
}
