import type { BudgetCategory, BudgetSummary, State } from '../types';

/** Budsjettert beløp per måned for én post. */
export function budgetFor(s: State, c: BudgetCategory, base: number): number {
  return s.budget.mode === 'kr' ? +(c.k ?? 0) || 0 : (base * (+c.p || 0)) / 100;
}

export function fixedIncome(s: State): number {
  const b = s.budget;
  return (b.netto || 0) + (b.stipend || 0) + (b.leie || 0) + (b.andre || 0);
}

export function budget(s: State): BudgetSummary {
  const b = s.budget;
  const base = fixedIncome(s);
  const vr = b.useVar ? b.var || 0 : 0;
  const net = base + vr;
  let sum = 0;
  let save = 0;
  let goal = 0;
  let pct = 0;
  for (const c of b.cats) {
    const v = budgetFor(s, c, base);
    sum += v;
    pct += +c.p || 0;
    if (c.s) save += v;
    if (c.g) goal += v;
  }
  return { base, vr, net, sum, pct, saveKr: save, save: net ? (save / net) * 100 : 0, goalKr: goal, left: net - sum };
}

/** Bytter mellom prosent og kroner og regner om alle poster. */
export function switchBudgetMode(s: State, mode: 'pct' | 'kr'): void {
  if (s.budget.mode === mode) return;
  const base = fixedIncome(s);
  for (const c of s.budget.cats) {
    if (mode === 'kr') c.k = Math.round((base * (+c.p || 0)) / 100);
    else if (base) c.p = Math.round(((+(c.k ?? 0) || 0) / base) * 1000) / 10;
  }
  s.budget.mode = mode;
}
