import { date, esc, kr, n4, pc, signClass } from '../format';
import { kpi, numInput, readField, table, td } from '../ui/components';
import type { View } from './context';
import { kindLabel, nordnetAccounts } from '../calc/worth';

export const portefolje: View = ({ s, M, csvMsg }) => {
  const P = M.P;
  const share = (v: number): string => (P.total ? pc((v / P.total) * 100, 0) : '–');

  const holdings = P.rows
    .filter((x) => x.u > 0)
    .map(
      (x) => `<tr>
  ${td('Verdipapir', `<b>${esc(x.name)}</b><div class="muted xs">${esc(x.isin)}</div>`)}
  ${td('Antall', n4(x.u))}
  ${td('GAV', n4(x.cost / x.u) + (x.est ? ' *' : ''))}
  ${td('Kurs nå', numInput(`manual.${x.isin}`, s.manual[x.isin], `Kurs nå for ${x.name}`, { optional: true, placeholder: n4(x.px) }))}
  ${td('Verdi', kr(x.val), 'b')}
  ${td('Urealisert', kr(x.gain), signClass(x.gain))}
  ${td('Realisert', kr(x.real), signClass(x.real))}
  ${td('Andel', share(x.val))}
</tr>`,
    )
    .join('');
  const cashRow = `<tr>${td('Verdipapir', '<b>Kontanter</b>')}${td('Antall', '')}${td('GAV', '')}${td('Kurs nå', '')}${td('Verdi', kr(P.cash), 'b')}${td('Urealisert', '')}${td('Realisert', '')}${td('Andel', share(P.cash))}</tr>`;

  const sold = P.rows.filter((x) => x.u <= 0);
  const soldHtml = sold.length
    ? `<details class="mt"><summary>Solgt i perioden (${sold.length})</summary>${table(
        ['Verdipapir', 'Realisert gevinst'],
        sold.map((x) => `<tr><td>${esc(x.name)}</td><td class="${signClass(x.real)}">${kr(x.real)}</td></tr>`).join(''),
      )}</details>`
    : '';

  const all = !!s.ui.allTx;
  const txs = [...s.tx].sort((a, b) => b.id - a.id);
  const txRows = (all ? txs : txs.slice(0, 12))
    .map(
      (t) =>
        `<tr><td>${date(t.d)}</td><td class="l">${esc(t.ty)}</td><td class="l">${esc(t.n || t.txt)}</td><td>${t.q ? n4(t.q) : ''}</td><td>${t.px ? n4(t.px) : ''}</td><td class="${signClass(t.amt)}">${kr(t.amt)}</td><td>${kr(t.bal)}</td></tr>`,
    )
    .join('');

  return `<div class="row"><h2>Portefølje</h2><span class="muted">${s.tx.length} transaksjoner${P.first ? ` · ${date(P.first)} til ${date(P.last)}` : ''}</span></div>
<div class="grid g4">
  ${kpi('Totalverdi', kr(P.total))}
  ${kpi('I fond og aksjer', kr(P.funds), `Urealisert <span class="${signClass(P.unreal)}">${kr(P.unreal)}</span>`)}
  ${kpi('Kontanter', kr(P.cash), P.total && P.cash / P.total > 0.2 ? `<span class="pill warn">${pc((P.cash / P.total) * 100, 0)} står uinvestert</span>` : '')}
  ${kpi('Realisert i perioden', kr(P.real), '', signClass(P.real))}
</div>
${
  P.accounts.length > 1
    ? `<div class="card"><div class="row"><h3>Kontoer</h3><a class="sm" href="#formue">Endre kontotype under Formue</a></div>${table(
        ['Konto', 'Type', 'Verdi', 'Andel'],
        nordnetAccounts(s, P)
          .map((a) => `<tr>${td('Konto', `<b>${esc(a.name)}</b>`)}${td('Type', esc(kindLabel(a.kind)) + (a.source === 'default' ? ' <span class="pill warn">velg type</span>' : ''))}${td('Verdi', kr(a.value), 'b')}${td('Andel', share(a.value))}</tr>`)
          .join(''),
        { stack: true },
      )}</div>`
    : ''
}
<div class="card"><h3>Beholdning</h3>
  ${table(['Verdipapir', 'Antall', 'GAV', 'Kurs nå', 'Verdi', 'Urealisert', 'Realisert', 'Andel'], holdings + cashRow, { stack: true })}
  <p class="note mt-s">Kurs nå: skriv inn dagens kurs, eller la feltet stå tomt for å bruke siste transaksjonskurs. * GAV er anslått for andeler kjøpt før eksportperioden.</p>
  ${soldHtml}
</div>
<div class="grid g2">
  <div class="card"><h3>Innskudd og kostnader i perioden</h3>
    ${readField('Innskudd', kr(P.dep))}${readField('Uttak', kr(P.wd))}${readField('Plattformavgift', kr(P.plat))}${readField('Kurtasje', kr(P.fees))}${readField('Forsikringskostnad', kr(P.ins))}${readField('Returprovisjon', kr(P.ret), '', 'pos-t')}
  </div>
  <div class="card"><h3>Last inn fra Nordnet</h3>
    <p class="note">Nordnet → Transaksjoner → Eksporter CSV. Velg filen her, så regnes beholdning, kontanter og gevinst ut. Eksporter hele historikken for riktig GAV. Filen leses bare i nettleseren din.</p>
    <p class="actions"><label class="btn" for="csv">Velg CSV-fil</label><input type="file" id="csv" accept=".csv,.txt" class="sr"></p>
    <p class="note" role="status">${esc(csvMsg)}</p>
  </div>
</div>
${
  s.tx.length
    ? `<div class="card"><div class="row"><h3>Transaksjoner</h3><button class="ghost" data-act="alltx">${all ? 'Vis færre' : 'Vis alle'}</button></div>${table(
        ['Dato', 'Type', 'Verdipapir / tekst', 'Antall', 'Kurs', 'Beløp', 'Saldo'],
        txRows,
      )}</div>`
    : ''
}`;
};
