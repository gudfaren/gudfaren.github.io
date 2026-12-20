import { esc, kr, mill, pc } from '../format';
import { goalChart } from '../ui/charts';
import { checkbox, field, ghostButton, kpi, monthInput, numInput, removeButton, table, td, textInput } from '../ui/components';
import type { BudgetSummary, State } from '../types';
import { goalPill } from './oversikt';
import type { View } from './context';

function monthsUntil(ym: string): number {
  const [y, m] = ym.split('-').map(Number);
  if (!y || !m) return 0;
  const now = new Date();
  return Math.max(1, (y - now.getFullYear()) * 12 + (m - 1 - now.getMonth()));
}

function savingsGoals(s: State, B: BudgetSummary): string {
  let total = 0;
  const rows = s.saves
    .map((x, i) => {
      const p = `saves.${i}`;
      const left = Math.max(0, (x.t || 0) - (x.h || 0));
      const mo = monthsUntil(x.d || '');
      const perMonth = mo ? left / mo : 0;
      const progress = x.t ? Math.min(100, ((x.h || 0) / x.t) * 100) : 0;
      total += perMonth;
      return `<tr>
  ${td('Sparemål', `${textInput(`${p}.n`, x.n, 'Navn på sparemål')}<div class="prog thin"><i style="width:${progress.toFixed(1)}%"></i></div>`, 'name-cell')}
  ${td('Mål', numInput(`${p}.t`, x.t, `Mål for ${x.n}`))}
  ${td('Spart', numInput(`${p}.h`, x.h, `Spart til ${x.n}`))}
  ${td('Ferdig til', monthInput(`${p}.d`, x.d || '', 'Ferdig til'))}
  ${td('Igjen', left ? kr(left) : '<span class="pill pos">Nådd</span>')}
  ${td('Per måned', left && mo ? kr(perMonth) : '–', 'b')}
  ${td('', removeButton('delsave', i, 'Fjern sparemål'), 'act-cell')}
</tr>`;
    })
    .join('');

  const body = s.saves.length
    ? `${table(['Sparemål', 'Mål', 'Spart', 'Ferdig til', 'Igjen', 'Per måned', ''], rows, { stack: true })}
<p class="note mt-s">Til sammen <b>${kr(total)} i måneden</b>. Budsjettet ditt setter av ${kr(B.saveKr)} til sparing${B.saveKr >= total ? ', så det går opp.' : `, så du mangler ${kr(total - B.saveKr)}.`}</p>`
    : '<p class="note">Legg inn mål som egenkapital til bolig, buffer eller en reise, så regner siden ut hvor mye du må spare i måneden.</p>';

  return `<div class="card"><div class="row"><h3>Kortsiktige sparemål</h3><span class="muted sm">Buffer, bolig, reise, bil …</span></div>${body}${ghostButton('addsave', 'Legg til sparemål')}</div>`;
}

export const maal: View = ({ s, M }) => {
  const { B, G } = M;
  const g = s.goal;
  const goalCat = s.budget.cats.find((c) => c.g)?.n;
  const years = G.rows
    .map(
      (r) =>
        `<tr${r.age === g.age ? ' class="hl-row"' : ''}><td>${r.age} år</td><td>${kr(r.c || 0)}</td><td>${kr(r.pre)}</td><td>${kr(r.dep)}</td><td>${kr(r.tax)}</td><td>${kr(r.net)}</td><td>${kr(r.real)}</td></tr>`,
    )
    .join('');

  return `<div class="row"><h2>${mill(g.target)} etter skatt ved ${g.age}${g.real ? ', i dagens kroner' : ''}</h2>${goalPill(G)}</div>
<div class="grid g4">
  ${kpi('Prognose etter skatt', kr(G.R.net), `Før skatt ${kr(G.R.pre)}`)}
  ${G.gap >= 0 ? kpi('Over målet', kr(G.gap), `Prognosen er høyere enn målet på ${kr(G.T)}`) : kpi('Mangler', kr(-G.gap), `Prognosen er lavere enn målet på ${kr(G.T)}`)}
  ${kpi('Nødvendig sparing', `${kr(G.need)} / mnd`, `Du sparer ${kr(G.m)} / mnd`)}
  ${kpi('I dagens kroneverdi', kr(G.R.real), `Med ${pc(g.infl)} inflasjon`)}
</div>
<div class="grid g32">
  <div class="card"><h3>Prognose</h3>${goalChart('goal', G, g.age)}
    <p class="note mt-s">Med 4 %-regelen kan ${mill(G.R.net)} gi rundt <b>${kr((G.R.net * 0.04) / 12)} i måneden</b>, eller ${kr((G.R.real * 0.04) / 12)} i dagens kroner, uten at pengene tar slutt over tid.</p>
  </div>
  <div class="card"><h3>Forutsetninger</h3>
    ${field('Mål etter skatt', 'goal.target', g.target, '', 'kr')}
    ${field('Fødselsår', 'goal.born', g.born)}
    ${field('Målalder', 'goal.age', g.age, '', 'år')}
    ${field('Forventet avkastning', 'goal.ret', g.ret, 'Nominell, per år', '%')}
    ${field('Årlig økning i sparing', 'goal.growth', g.growth, '', '%')}
    ${field('Inflasjon', 'goal.infl', g.infl, '', '%')}
    ${field('Skatt på gevinst', 'goal.tax', g.tax, 'Aksjer og aksjefond 2026. Brukes også under Formue', '%')}
    ${checkbox('goal.real', g.real, 'Målet er i dagens kroneverdi')}
    ${checkbox('goal.useB', g.useB, 'Hent sparebeløp fra budsjettet')}
    ${g.useB ? `<p class="note">Bruker posten merket som langsiktig sparing i budsjettet${goalCat ? ` («${esc(goalCat)}»)` : ''}: <b>${kr(B.goalKr)} / mnd</b>.${goalCat ? '' : ' Ingen post er merket, så beløpet er 0. Slå av og skriv inn beløpet selv.'}</p>` : field('Sparing per måned', 'goal.monthly', g.monthly, '', 'kr')}
    ${checkbox('goal.useP', g.useP, 'Bruk Nordnet-porteføljen som startkapital')}
    ${g.useP ? `<p class="note">Startkapital ${kr(G.start)}, av dette regnes ${kr(G.basis)} som egne innskudd som tas ut skattefritt.</p>` : ''}
    ${g.useP ? '' : field('Startkapital', 'goal.start', g.start, 'Sett 0 hvis fondene skal til bolig', 'kr') + field('Herav egne innskudd', 'goal.basis', g.basis, 'Skattefri del', 'kr')}
  </div>
</div>
<div class="card"><details><summary>År for år</summary>${table(
    ['Alder', 'Innskudd i året', 'Verdi før skatt', 'Sum innskudd', 'Skatt ved uttak', 'Etter skatt', 'Dagens kroner'],
    years,
  )}</details>
  <p class="note mt-s">Forenklet modell: jevne innskudd gjennom året, skatt på all gevinst ved uttak, skjermingsfradrag er ikke med (gir litt forsiktige tall). Avkastningen er en antakelse, ikke en garanti.</p>
</div>
${savingsGoals(s, B)}`;
};
