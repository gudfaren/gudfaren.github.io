import { aiPendingCount, categorize, categoryOptions, merchantGroups, monthsWithData, summarize, UNKNOWN, type MerchantGroup } from '../bank/categorize';
import { budgetFor } from '../calc/budget';
import { date, esc, kr, monthLabel, signClass } from '../format';
import { kpi, table, td } from '../ui/components';
import type { View } from './context';

function select(key: string, current: string, options: string[], label: string): string {
  const opts = [current === UNKNOWN ? `<option value="" selected>Velg kategori …</option>` : '', ...options.map((o) => `<option${o === current ? ' selected' : ''}>${esc(o)}</option>`)].join('');
  return `<select class="cat" data-act-change="setcat" data-k="${esc(key)}" aria-label="${esc(label)}">${opts}</select>`;
}

const sourceBadge = (g: MerchantGroup): string =>
  g.source === 'ai' ? '<span class="pill sm-pill">AI</span>' : g.source === 'auto' ? '<span class="pill sm-pill">Auto</span>' : '';

function groupRow(g: MerchantGroup, options: string[]): string {
  return `<tr>
  ${td('Mottaker', `<b>${esc(g.title)}</b><div class="muted xs">${g.count} ${g.count === 1 ? 'transaksjon' : 'transaksjoner'} · sist ${date(g.last)}</div>`, 'name-cell')}
  ${td('Sum', kr(g.total), signClass(g.total))}
  ${td('Kategori', `<span class="catwrap">${select(g.key, g.cat, options, `Kategori for ${g.title}`)}${sourceBadge(g)}</span>`)}
</tr>`;
}

export const forbruk: View = ({ s, M, bankMsg }) => {
  const months = monthsWithData(s);
  const importCard = `<div class="card"><h3>Importer fra Nordea</h3>
<p class="note">I nettbanken: åpne kontoen, velg periode og trykk <b>Last ned</b> (CSV). Du kan importere flere kontoer og perioder. Transaksjoner du allerede har, hoppes over. Filen leses bare i nettleseren din.</p>
<p class="actions"><label class="btn" for="bankcsv">Velg CSV-fil fra Nordea</label><input type="file" id="bankcsv" accept=".csv,.txt,text/csv" class="sr">${s.bank.tx.length ? '<button class="ghost danger" data-act="bankclear">Slett banktransaksjoner</button>' : ''}</p>
<p class="note" role="status">${esc(bankMsg)}</p></div>`;

  if (!months.length) {
    return `<div class="row"><h2>Forbruk</h2></div>
<div class="card"><p class="note">Importer transaksjonene dine fra Nordea, så sorteres de automatisk på budsjettpostene. Det du faktisk har brukt, vises da rett i budsjettet.</p></div>${importCard}`;
  }

  const month = s.ui.spendMonth && months.includes(s.ui.spendMonth) ? s.ui.spendMonth : months[0]!;
  const sum = summarize(s, month);
  const options = categoryOptions(s);
  const groups = merchantGroups(s);
  const needHelp = groups.filter((g) => g.cat === UNKNOWN);
  const pendingAi = aiPendingCount(s);

  const bars = s.budget.cats
    .map((c) => {
      const used = sum.spent[c.n] ?? 0;
      const bud = budgetFor(s, c, M.B.base);
      const w = bud ? Math.min(100, (used / bud) * 100) : used > 0 ? 100 : 0;
      return `<div class="brow"><span>${esc(c.n)}</span><span class="t"><i class="${used > bud ? 'over' : ''}" style="width:${w.toFixed(1)}%"></i></span><span class="num muted">${kr(used)} / ${kr(bud)}</span></div>`;
    })
    .join('');

  const monthTx = s.bank.tx.filter((t) => t.d.startsWith(month));
  const all = !!s.ui.allBankTx;
  const txRows = (all ? monthTx : monthTx.slice(0, 25))
    .map((t) => {
      const c = categorize(s, t);
      return `<tr><td>${date(t.d)}</td><td class="l">${esc(t.title)}<div class="muted xs">${esc(t.type)}</div></td><td class="l">${c.cat === UNKNOWN ? '<span class="pill warn">Ukjent</span>' : esc(c.cat)}</td><td class="${signClass(t.amt)}">${kr(t.amt)}</td></tr>`;
    })
    .join('');

  const helpCard = needHelp.length
    ? `<div class="card help"><div class="row"><h3>Trenger hjelp (${needHelp.length})</h3>${
        pendingAi ? `<button data-act="bankai">Kategoriser ${pendingAi} med AI</button>` : ''
      }</div>
<p class="note">Velg kategori for disse mottakerne. Valget gjelder alle transaksjoner fra samme mottaker, også ved neste import.${
        pendingAi ? ' AI får bare butikknavn, betalingstype og beløp, aldri navn på personer eller kontonummer.' : ''
      }</p>
${table(['Mottaker', 'Sum', 'Kategori'], (s.ui.allHelp ? needHelp : needHelp.slice(0, 12)).map((g) => groupRow(g, options)).join(''), { stack: true })}${
        needHelp.length > 12 ? `<p class="actions"><button class="ghost" data-act="allhelp">${s.ui.allHelp ? 'Vis færre' : `Vis alle ${needHelp.length}`}</button></p>` : ''
      }</div>`
    : `<div class="card"><p class="note"><span class="pill pos">Alt er kategorisert</span> Du kan endre kategorier under «Alle mottakere».</p></div>`;

  return `<div class="row"><h2>Forbruk</h2><label class="month"><span class="muted sm">Måned</span><select id="spend-month" data-act-change="spendmonth" aria-label="Måned">${months
    .map((m) => `<option value="${m}"${m === month ? ' selected' : ''}>${monthLabel(m)}</option>`)
    .join('')}</select></label></div>
<div class="grid g4">
  ${kpi('Brukt', kr(sum.total), `på budsjettposter i ${monthLabel(month)}`)}
  ${kpi('Inntekt', kr(sum.income), 'Lønn, støtte og innbetalinger')}
  ${kpi('Ikke kategorisert', kr(sum.unknown), sum.unknown ? 'Velg kategori under' : 'Alt er sortert', sum.unknown ? 'warn-t' : '')}
  ${kpi('Transaksjoner', String(monthTx.length), `${s.bank.tx.length} totalt`)}
</div>
<div class="card"><h3>Forbruk mot budsjett</h3><div class="bars">${bars}</div><p class="note mt-s">Dette fylles automatisk inn som «Faktisk» i budsjettet, med mindre du skriver et eget tall der.</p></div>
${helpCard}
<div class="card"><details><summary>Alle mottakere (${groups.length})</summary>${table(['Mottaker', 'Sum', 'Kategori'], groups.map((g) => groupRow(g, options)).join(''), { stack: true })}</details></div>
<div class="card"><div class="row"><h3>Transaksjoner i ${monthLabel(month)}</h3>${monthTx.length > 25 ? `<button class="ghost" data-act="allbanktx">${all ? 'Vis færre' : `Vis alle ${monthTx.length}`}</button>` : ''}</div>
${table(['Dato', 'Mottaker', 'Kategori', 'Beløp'], txRows)}</div>
${importCard}`;
};
