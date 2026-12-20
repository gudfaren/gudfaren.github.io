import { date, kr, mill, monthLabel, pc, signClass } from '../format';
import { budgetChart, goalChart, shareChart, SOFT } from '../ui/charts';
import { kpi, readField } from '../ui/components';
import type { BudgetSummary, GoalSummary, Portfolio, State } from '../types';
import { actualFor, budgetFor } from '../calc/budget';
import { summarize } from '../bank/categorize';
import { historyChange } from './formue';
import type { View } from './context';

export function goalPill(G: GoalSummary): string {
  return G.gap >= 0
    ? '<span class="pill pos">Foran skjema</span>'
    : `<span class="pill warn">Mangler ${kr(Math.max(0, G.need - G.m))} / mnd</span>`;
}

/** Hva Nordnet-pengene står i nå, de største postene for seg og resten samlet. */
export function allocation(P: Portfolio): string {
  if (!P.total) return '<p class="note">Last inn transaksjonsfila fra Nordnet under <a href="#portefolje">Portefølje</a>, så ser du fordelingen her.</p>';
  const items = P.rows.filter((x) => x.val > 0).map((x) => ({ label: x.name, value: x.val }));
  const top = items.slice(0, 4);
  const rest = items.slice(4).reduce((a, x) => a + x.value, 0);
  if (rest > 0) top.push({ label: 'Andre fond og aksjer', value: rest });
  top.push({ label: 'Kontanter', value: P.cash });
  return shareChart('ov-alloc', top, 'Fordeling av Nordnet-porteføljen');
}

/** Budsjett og faktisk forbruk per post for valgt budsjettmåned. */
export function budgetRows(s: State, B: BudgetSummary): { n: string; bud: number; act: number }[] {
  const fromBank = s.bank.tx.length ? summarize(s, s.budget.month).spent : {};
  return s.budget.cats.map((c, i) => ({ n: c.n, bud: budgetFor(s, c, B.base), act: actualFor(s, s.budget.month, i, fromBank).value }));
}

export function budgetBars(s: State, B: BudgetSummary, id: string): string {
  return budgetChart(id, budgetRows(s, B));
}

export const oversikt: View = ({ s, M }) => {
  const { P, B, G, W } = M;
  const h = new Date().getHours();
  const hi = h < 10 ? 'God morgen' : h < 18 ? 'God dag' : 'God kveld';
  const hasTx = s.tx.length > 0;
  const empty = !hasTx && !W.a && !W.debt;
  const intro = hasTx
    ? `Samlet verdi på Nordnet${P.accounts.length > 1 ? `, ${P.accounts.length} kontoer` : ''}, regnet ut fra transaksjonsfila (siste transaksjon ${date(P.last)}). ${kr(P.funds)} i fond og aksjer og ${kr(P.cash)} i kontanter. Kurser oppdateres ikke automatisk, se Portefølje.`
    : empty
      ? 'Kom i gang: fyll inn inntekt under <a href="#budsjett">Budsjett</a>, legg inn kontoer under <a href="#formue">Formue</a>, eller last opp transaksjonene dine fra Nordnet under <a href="#portefolje">Portefølje</a>.'
      : 'Netto formue: alt du eier minus gjeld. Last opp Nordnet-transaksjoner under <a href="#portefolje">Portefølje</a> for å se porteføljen her.';

  return `<section class="hero"><div class="hi">${hi} · ${hasTx ? 'Nordnet i dag' : 'Netto formue'}</div><h1 class="num">${kr(hasTx ? P.total : W.net)}</h1><p>${intro}</p></section>
<div class="grid g4">
  ${kpi('Netto formue', kr(W.net), historyChange(s) || 'Eiendeler minus gjeld')}
  ${kpi(`Prognose ved ${s.goal.age}, etter skatt`, mill(G.R.net), goalPill(G))}
  ${kpi('Sparing mot målet', `${kr(G.m)} / mnd`, `Nødvendig: ${kr(G.need)} / mnd`)}
  ${kpi('Sparerate', pc(B.save, 0), `${kr(B.saveKr)} av ${kr(B.net)} netto`)}
</div>
<div class="grid g32">
  <div class="card"><div class="row"><h3>Veien til ${mill(s.goal.target)} etter skatt</h3><span class="muted sm">${G.N} år igjen</span></div>${goalChart('ov-goal', G, s.goal.age)}</div>
  <div class="card">
    <h3>Nordnet nå</h3>${allocation(P)}
    <h3 class="mt">Fremdrift mot målet</h3><div class="prog"><i style="width:${Math.min(100, G.now * 100).toFixed(1)}%"></i></div>
    <p class="note mt-s">Startkapitalen (${kr(G.start)}) utgjør ${pc(G.now * 100)} av målet${s.goal.real ? ' slik det blir i fremtidige kroner' : ''}, før skatt.</p>
    <h3 class="mt">${P.first ? 'Siden ' + date(P.first) : 'Gevinst og kostnader'}</h3>
    ${readField('Realisert gevinst', kr(P.real), '', signClass(P.real))}
    ${readField('Urealisert gevinst', kr(P.unreal), '', signClass(P.unreal))}
    ${readField('Kostnader netto', kr(P.cost))}
  </div>
</div>
<div class="card"><div class="row"><h3>Brukt mot budsjett · ${monthLabel(s.budget.month)}</h3><a class="btn" href="#budsjett">Åpne budsjett</a></div>${budgetBars(s, B, 'ov-budget')}<div class="legend"><span><b style="background:${SOFT.sage}"></b>Brukt</span><span><b style="background:${SOFT.rose}"></b>Over budsjett</span><span><b class="outline"></b>Budsjett</span></div></div>`;
};
