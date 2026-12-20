import { date, esc, kr, mill, pc, signClass } from '../format';
import { goalChart } from '../ui/charts';
import { kpi, readField } from '../ui/components';
import type { BudgetSummary, GoalSummary, Portfolio, State } from '../types';
import { actualFor, budgetFor } from '../calc/budget';
import { summarize } from '../bank/categorize';
import { historyChange } from './formue';
import type { View } from './context';

const COLORS = ['var(--ink)', 'var(--accent)', '#2B4EF5', '#14A38B', '#8E8E93'];

export function goalPill(G: GoalSummary): string {
  return G.gap >= 0
    ? '<span class="pill pos">Foran skjema</span>'
    : `<span class="pill warn">Mangler ${kr(Math.max(0, G.need - G.m))} / mnd</span>`;
}

export function allocation(P: Portfolio): string {
  const items = P.rows.filter((x) => x.val > 0).map((x) => ({ n: x.name, v: x.val }));
  items.push({ n: 'Kontanter', v: P.cash });
  let bar = '';
  let legend = '';
  items.forEach((it, i) => {
    const c = COLORS[i % COLORS.length];
    const w = P.total ? (it.v / P.total) * 100 : 0;
    bar += `<i style="width:${w.toFixed(2)}%;background:${c}"></i>`;
    legend += `<span><b style="background:${c}"></b>${esc(it.n)} · ${pc(w, 0)}</span>`;
  });
  return `<div class="stack">${bar}</div><div class="legend">${legend}</div>`;
}

export function budgetBars(s: State, B: BudgetSummary): string {
  const fromBank = s.bank.tx.length ? summarize(s, s.budget.month).spent : {};
  return `<div class="bars">${s.budget.cats
    .map((c, i) => {
      const bud = budgetFor(s, c, B.base);
      const a = actualFor(s, s.budget.month, i, fromBank).value;
      const w = bud ? Math.min(100, (a / bud) * 100) : 0;
      return `<div class="brow"><span>${esc(c.n)}</span><span class="t"><i class="${a > bud ? 'over' : ''}" style="width:${w.toFixed(1)}%"></i></span><span class="num muted">${kr(a)} / ${kr(bud)}</span></div>`;
    })
    .join('')}</div>`;
}

export const oversikt: View = ({ s, M }) => {
  const { P, B, G, W } = M;
  const h = new Date().getHours();
  const hi = h < 10 ? 'God morgen' : h < 18 ? 'God dag' : 'God kveld';
  const hasTx = s.tx.length > 0;
  const empty = !hasTx && !W.a && !W.debt;
  const intro = hasTx
    ? `Verdi på Nordnet-kontoen etter siste transaksjon ${date(P.last)}. ${kr(P.funds)} i fond og ${kr(P.cash)} i kontanter.`
    : empty
      ? 'Kom i gang: fyll inn inntekt under <a href="#budsjett">Budsjett</a>, legg inn kontoer under <a href="#formue">Formue</a>, eller last opp transaksjonene dine fra Nordnet under <a href="#portefolje">Portefølje</a>.'
      : 'Netto formue: alt du eier minus gjeld. Last opp Nordnet-transaksjoner under <a href="#portefolje">Portefølje</a> for å se porteføljen her.';

  return `<section class="hero"><div class="hi">${hi}</div><h1 class="num">${kr(hasTx ? P.total : W.net)}</h1><p>${intro}</p></section>
<div class="grid g4">
  ${kpi('Netto formue', kr(W.net), historyChange(s) || 'Eiendeler minus gjeld')}
  ${kpi(`Prognose ved ${s.goal.age}, etter skatt`, mill(G.R.net), goalPill(G))}
  ${kpi('Sparing mot målet', `${kr(G.m)} / mnd`, `Nødvendig: ${kr(G.need)} / mnd`)}
  ${kpi('Sparerate', pc(B.save, 0), `${kr(B.saveKr)} av ${kr(B.net)} netto`)}
</div>
<div class="grid g32">
  <div class="card"><div class="row"><h3>Veien til ${mill(s.goal.target)} etter skatt</h3><span class="muted sm">${G.N} år igjen</span></div>${goalChart(G, s.goal.age)}</div>
  <div class="card">
    <h3>Kontoen nå</h3>${allocation(P)}
    <h3 class="mt">Fremdrift mot målet</h3><div class="prog"><i style="width:${Math.min(100, G.now * 100).toFixed(1)}%"></i></div>
    <p class="note mt-s">${pc(G.now * 100)} av målet er på plass i dag.</p>
    <h3 class="mt">${P.first ? 'Siden ' + date(P.first) : 'Gevinst og kostnader'}</h3>
    ${readField('Realisert gevinst', kr(P.real), '', signClass(P.real))}
    ${readField('Urealisert gevinst', kr(P.unreal), '', signClass(P.unreal))}
    ${readField('Kostnader netto', kr(P.cost))}
  </div>
</div>
<div class="card"><div class="row"><h3>Budsjett denne måneden</h3><a class="btn" href="#budsjett">Åpne budsjett</a></div>${budgetBars(s, B)}</div>`;
};
