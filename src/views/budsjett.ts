import { kr, monthLabel, pc, signClass } from '../format';
import { SOFT, spendTrendChart } from '../ui/charts';
import { actualFor, budgetFor } from '../calc/budget';
import { monthsWithData, summarize } from '../bank/categorize';
import { checkbox, field, ghostButton, kpi, monthInput, numInput, readField, removeButton, segmented, table, td, textInput } from '../ui/components';
import { budgetBars } from './oversikt';
import type { View } from './context';

/**
 * Forbruk per måned mot budsjettet. Vises bare når det finnes banktall for minst to måneder,
 * ellers sier grafen ingenting. Sparing holdes utenfor på begge sider, så overføringer
 * til fond ikke ser ut som forbruk.
 */
function trendCard(s: Parameters<View>[0]['s'], B: Parameters<View>[0]['M']['B']): string {
  const months = monthsWithData(s).slice(0, 6).reverse();
  if (months.length < 2) return '';
  const spendCats = s.budget.cats.filter((c) => !c.s);
  const budget = spendCats.reduce((a, c) => a + budgetFor(s, c, B.base), 0);
  if (budget <= 0) return '';
  const data = months.map((m) => {
    const sum = summarize(s, m);
    return { m, spent: spendCats.reduce((a, c) => a + (sum.spent[c.n] ?? 0), 0) };
  });
  const avg = data.reduce((a, x) => a + x.spent, 0) / data.length;
  const over = data.filter((x) => x.spent > budget).length;
  return `<div class="card"><div class="row"><h3>Forbruk per måned</h3><span class="muted sm">Snitt ${kr(avg)} · budsjett ${kr(budget)}</span></div>
${spendTrendChart('bud-trend', data, budget)}
<div class="legend"><span><b style="background:${SOFT.sage}"></b>Brukt</span><span><b style="background:${SOFT.rose}"></b>Over budsjett</span><span><b class="dash"></b>Budsjett for forbruk</span></div>
<p class="note mt-s">Fra banktransaksjonene under Forbruk. Bare forbruksposter er med, ikke sparing. ${over ? `Over budsjettet i ${over} av ${data.length} måneder.` : `Innenfor budsjettet alle ${data.length} månedene.`}${months.length && months[months.length - 1] === new Date().toISOString().slice(0, 7) ? ' Inneværende måned er ikke ferdig ennå.' : ''}</p></div>`;
}

export const budsjett: View = ({ s, M }) => {
  const B = M.B;
  const bg = s.budget;
  const kroner = bg.mode === 'kr';
  const fromBank = s.bank.tx.length ? summarize(s, bg.month).spent : {};
  const hasBank = s.bank.tx.some((t) => t.d.startsWith(bg.month));
  let spent = 0;

  const rows = bg.cats
    .map((c, i) => {
      const bud = budgetFor(s, c, B.base);
      const actual = actualFor(s, bg.month, i, fromBank);
      const a = actual.value;
      spent += a;
      const main = kroner
        ? `<span class="fin">${numInput(`budget.cats.${i}.k`, c.k, `Beløp for ${c.n}`)}<span class="unit">kr</span></span>`
        : `<span class="fin">${numInput(`budget.cats.${i}.p`, c.p || 0, `Prosent for ${c.n}`, { cls: 'pct' })}<span class="unit">%</span></span>`;
      const derived = kroner ? (B.base ? pc((bud / B.base) * 100) : '–') : kr(bud);
      return `<tr>
  ${td('Post', textInput(`budget.cats.${i}.n`, c.n, 'Navn på post'), 'name-cell')}
  ${td(kroner ? 'Beløp / mnd' : 'Andel', main)}
  ${td(kroner ? 'Andel' : 'Beløp / mnd', derived, 'muted')}
  ${td('Faktisk', numInput(`budget.actual.${bg.month}.${i}`, actual.manual ? a : null, `Faktisk for ${c.n}`, { optional: true, placeholder: actual.bank != null ? kr(actual.bank).replace(' kr', '') : '0', cls: actual.bank != null && !actual.manual ? 'from-bank' : '' }))}
  ${td('Igjen', kr(bud - a), signClass(bud - a))}
  ${td('Per år', kr(bud * 12))}
  ${td('', removeButton('delcat', i, 'Fjern post'), 'act-cell')}
</tr>`;
    })
    .join('');

  const sumRow = `<tr class="sum">${td('Post', '<b>Sum</b>')}${td(kroner ? 'Beløp / mnd' : 'Andel', `<b>${kroner ? kr(B.sum) : pc(B.pct)}</b>`)}${td(kroner ? 'Andel' : 'Beløp / mnd', kroner ? (B.base ? pc((B.sum / B.base) * 100) : '–') : kr(B.sum), 'muted')}${td('Faktisk', `<b>${kr(spent)}</b>`)}${td('Igjen', `<b>${kr(B.sum - spent)}</b>`, signClass(B.sum - spent))}${td('Per år', `<b>${kr(B.sum * 12)}</b>`)}${td('', '', 'act-cell')}</tr>`;

  const status = kroner
    ? B.left >= 0
      ? `<span class="pill pos">${kr(B.left)} ufordelt</span>`
      : `<span class="pill neg">${kr(-B.left)} over inntekten</span>`
    : Math.abs(B.pct - 100) < 0.01
      ? '<span class="pill pos">Fordelingen summerer til 100 %</span>'
      : `<span class="pill neg">Fordelingen summerer til ${pc(B.pct)} – juster til 100 %</span>`;

  const grossHint = bg.brutto > 0 && bg.netto > 0 ? `Skattetrekk ca. ${pc((1 - bg.netto / bg.brutto) * 100, 0)}. Brukes ikke i utregningene` : 'Valgfritt. Brukes ikke i utregningene, bare til å vise skattetrekket';

  return `<div class="row"><h2>Budsjett</h2>${status}</div>
<div class="grid g4">
  ${kpi('Til fordeling', `${kr(B.net)} / mnd`, B.vr ? `Herav variabelt ${kr(B.vr)}` : 'Fast inntekt')}
  ${kpi('Sparing og investering', `${kr(B.saveKr)} / mnd`, `${pc(B.save, 0)} sparerate`)}
  ${kpi('Til det langsiktige målet', `${kr(B.goalKr)} / mnd`)}
  ${kpi(`Brukt i ${monthLabel(bg.month)}`, kr(spent), `av ${kr(B.sum)} budsjettert, sparing medregnet`)}
</div>
<div class="grid g32">
  <div class="card">
    <div class="row"><h3 class="m0">Fordeling</h3>${segmented('bmode', bg.mode, [['pct', 'Prosent'], ['kr', 'Kroner']], 'Budsjetter i')}</div>
    <div class="row sub"><span class="note">${kroner ? 'Sett et fast beløp per post.' : `Andel av fast inntekt, ${kr(B.base)} / mnd.`}${hasBank ? ' «Faktisk» hentes fra banktransaksjonene under Forbruk.' : ''}</span><label class="month"><span class="muted sm">Faktisk forbruk for</span>${monthInput('budget.month', bg.month, 'Måned for faktisk forbruk')}</label></div>
    ${table(['Post', kroner ? 'Beløp / mnd' : 'Andel', kroner ? 'Andel' : 'Beløp / mnd', 'Faktisk', 'Igjen', 'Per år', ''], rows + sumRow, { stack: true })}
    ${ghostButton('addcat', 'Legg til post')}
  </div>
  <div class="card"><h3>Inntekt per måned</h3>
    ${field('Netto lønn', 'budget.netto', bg.netto, 'Det som kommer inn på konto', 'kr')}
    ${field('Bruttolønn', 'budget.brutto', bg.brutto, grossHint, 'kr')}
    ${field('Stipend og lån', 'budget.stipend', bg.stipend, 'Lånekassen, utbetalt', 'kr')}
    ${field('Leieinntekter', 'budget.leie', bg.leie, 'Fra utleie av bolig', 'kr')}
    ${field('Andre faste inntekter', 'budget.andre', bg.andre, '', 'kr')}
    ${field('Bonus, overtid og variabelt', 'budget.var', bg.var, 'Snitt per måned', 'kr')}
    ${checkbox('budget.useVar', bg.useVar, 'Ta med variable inntekter i budsjettet')}
    <div class="mt-s"></div>
    ${readField('Fast inntekt', kr(B.base))}
    ${bg.var ? readField('Variabelt', kr(bg.var), bg.useVar ? 'Tas med' : 'Holdes utenfor') : ''}
    ${readField('Til fordeling', kr(B.net))}
    <p class="note mt-s">${kroner ? '' : 'Prosentene regnes av fast inntekt. Variable inntekter kommer i tillegg og står som ufordelt. '}Posten «Langsiktig investering» brukes som sparing mot målet under Mål.</p>
  </div>
</div>
<div class="card"><div class="row"><h3>Brukt mot budsjett · ${monthLabel(bg.month)}</h3><span class="legend inline"><span><b style="background:${SOFT.sage}"></b>Innenfor</span><span><b style="background:${SOFT.rose}"></b>Over budsjett</span></span></div>${budgetBars(s, B, 'bud-cats')}</div>
${trendCard(s, B)}`;
};
