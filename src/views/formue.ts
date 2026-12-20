import { kr, monthLabel, pc, signClass } from '../format';
import { KINDS_SHORT as KINDS, taxableGain, taxOnWithdrawal, usesEquityShare } from '../calc/tax';
import { nordnetAccounts } from '../calc/worth';
import { historyChart, stackBar } from '../ui/charts';
import { ghostButton, kpi, numInput, readField, removeButton, selectInput, table, td, textInput } from '../ui/components';
import type { Model, State } from '../types';
import type { View } from './context';

export function historyChange(s: State): string {
  const h = s.hist;
  if (h.length < 2) return '';
  const d = h[h.length - 1]!.net - h[h.length - 2]!.net;
  return `<span class="${signClass(d)}">${d > 0 ? '+' : d < 0 ? '−' : ''}${kr(Math.abs(d))}</span> siden ${monthLabel(h[h.length - 2]!.m)}`;
}

function historyCard(s: State): string {
  const h = s.hist;
  const head = `<div class="row"><h3>Utvikling</h3>${h.length > 1 ? `<span class="muted sm">${historyChange(s)}</span>` : ''}</div>`;
  if (h.length < 2) {
    return `<div class="card">${head}<p class="note">Siden lagrer netto formue én gang i måneden når du oppdaterer tallene. Kom tilbake neste måned, så ser du utviklingen her.${
      h.length ? ` Første punkt: ${monthLabel(h[0]!.m)}, ${kr(h[0]!.net)}.` : ''
    }</p></div>`;
  }
  const rows = [...h]
    .reverse()
    .map((p, j) => {
      const i = h.length - 1 - j;
      return `<tr><td>${monthLabel(p.m)}</td><td class="b">${kr(p.net)}</td><td>${kr(p.liq)}</td><td>${kr(p.hv)}</td><td>${kr(p.debt)}</td><td>${removeButton('delhist', i, 'Fjern måned')}</td></tr>`;
    })
    .join('');
  return `<div class="card">${head}${historyChart(h)}
<details class="mt-s"><summary>Alle måneder</summary>${table(['Måned', 'Netto formue', 'Likvide', 'Bolig', 'Gjeld', ''], rows)}</details>
<p class="note mt-s">Ett punkt per måned lagres automatisk når du endrer tall.</p></div>`;
}

const rateText = (r: number): string => pc(r, r % 1 ? 2 : 0);

function nordnetCard(s: State, M: Model): string {
  const accs = nordnetAccounts(s, M.P);
  if (!accs.length) return '';
  const rows = accs
    .map((a) => {
      const p = `nordnet.${a.acct || '_'}`;
      const cfg = s.nordnet[a.acct || '_'];
      const eq = usesEquityShare(a.kind)
        ? `<span class="fin">${numInput(`${p}.eq`, cfg?.eq ?? null, `Aksjeandel for ${a.name}`, { optional: true, placeholder: '100', cls: 'pct' })}<span class="unit">%</span></span>`
        : '<span class="muted">–</span>';
      return `<tr>
  ${td('Konto', `${textInput(`${p}.n`, cfg?.n ?? '', 'Navn på konto').replace('value=""', `value="" placeholder="${a.name}"`)}`, 'name-cell')}
  ${td('Type', `${selectInput(`${p}.t`, a.kind, KINDS, `Kontotype for ${a.name}`)}${a.source === 'file' ? '<div class="muted xs">Gjenkjent fra fila</div>' : a.source === 'default' ? '<div class="warn-t xs">Ukjent, velg type</div>' : ''}`)}
  ${td('Verdi nå', kr(a.value), 'b')}
  ${td('Innskudd', numInput(`${p}.dep`, cfg?.dep ?? null, `Innskudd for ${a.name}`, { optional: true, placeholder: Math.round(a.depAuto).toLocaleString('nb-NO') }))}
  ${td('Gevinst', a.kind === 'IPS' ? '<span class="muted">–</span>' : kr(a.gain), signClass(a.gain))}
  ${td('Aksjeandel', eq)}
  ${td('Skatt ved uttak', `${kr(a.tax)}<div class="muted xs">${rateText(a.rate)}${a.kind === 'IPS' ? ' av alt' : ''}</div>`)}
</tr>`;
    })
    .join('');
  const sum = accs.reduce((o, a) => ({ v: o.v + a.value, t: o.t + a.tax }), { v: 0, t: 0 });
  const sumRow =
    accs.length > 1
      ? `<tr class="sum">${td('Konto', '<b>Sum Nordnet</b>')}${td('Type', '')}${td('Verdi nå', `<b>${kr(sum.v)}</b>`)}${td('Innskudd', '')}${td('Gevinst', '')}${td('Aksjeandel', '')}${td('Skatt ved uttak', `<b>${kr(sum.t)}</b>`)}</tr>`
      : '';
  const noAcct = accs.length === 1 && !accs[0]!.acct;
  return `<div class="card"><div class="row"><h3>Nordnet</h3><span class="muted sm">Fra CSV-fila under Portefølje</span></div>
  ${table(['Konto', 'Type', 'Verdi nå', 'Innskudd', 'Gevinst', 'Aksjeandel', 'Skatt ved uttak'], rows + sumRow, { stack: true })}
  <p class="note mt-s">${
    noAcct ? 'Fila ble lest inn før siden kunne skille kontoer. Last den inn på nytt under Portefølje for å få én rad per konto. ' : ''
  }Kontotypen står ikke i Nordnet-fila. IKZ og IPS kjennes igjen på transaksjonene, ellers må du velge typen selv. Riktig type gir riktig skatt. Innskudd regnes ut fra fila. Dekker ikke fila hele kontoens historikk, skriver du inn riktig innskudd selv.</p>
  <details class="mt-s"><summary>Slik regnes skatten</summary><p class="note"><b>ASK:</b> uttak over innskudd skattes med ${rateText(s.goal.tax)}. <b>IKZ:</b> gevinsten skattes ved uttak. Satsen følger aksjeandelen: 0–20 % aksjer gir 22 %, 80–100 % gir ${rateText(s.goal.tax)}, og imellom blandes satsene. Har du bare rentefond, sett aksjeandel til 0. <b>AF:</b> gevinsten på beholdningen skattes når du selger. <b>IPS:</b> hele utbetalingen skattes med 22 %, og kontoen er låst til pensjonsalder, så den regnes ikke som likvid. Skjermingsfradrag er ikke med, så tallene er litt forsiktige.</p></details>
</div>`;
}

export const formue: View = ({ s, M }) => {
  const { P, B, W } = M;
  const w = s.worth;
  const t = s.goal.tax;
  const expenses = B.net - B.saveKr;
  const buffer = w.assets[1]?.v || 0;

  const list = (k: 'assets' | 'debts'): string =>
    w[k]
      .map((x, i) => {
        const p = `worth.${k}.${i}`;
        return `<div class="field">${textInput(`${p}.n`, x.n, 'Navn')}<span class="fin">${numInput(`${p}.v`, x.v, `Beløp for ${x.n}`)}${removeButton('delw', i, 'Fjern', ` data-k="${k}"`)}</span></div>`;
      })
      .join('');

  const funds = w.ask
    .map((x, i) => {
      const p = `worth.ask.${i}`;
      const kind = x.t ?? 'ASK';
      const tx = { kind, value: x.v || 0, dep: x.dep || 0, eq: x.eq, stockRate: t };
      const gain = taxableGain(tx);
      const eq = usesEquityShare(kind)
        ? `<span class="fin">${numInput(`${p}.eq`, x.eq ?? null, `Aksjeandel for ${x.n}`, { optional: true, placeholder: '100', cls: 'pct' })}<span class="unit">%</span></span>`
        : '<span class="muted">–</span>';
      return `<tr>
  ${td('Konto', textInput(`${p}.n`, x.n, 'Navn på konto'), 'name-cell')}
  ${td('Type', selectInput(`${p}.t`, kind, KINDS, `Kontotype for ${x.n}`))}
  ${td('Verdi nå', numInput(`${p}.v`, x.v, `Verdi nå for ${x.n}`))}
  ${td('Innskudd', numInput(`${p}.dep`, x.dep, `Innskudd for ${x.n}`))}
  ${td('Gevinst', kind === 'IPS' ? '<span class="muted">–</span>' : kr(gain), signClass(gain))}
  ${td('Aksjeandel', eq)}
  ${td('Skatt ved uttak', kr(taxOnWithdrawal(tx)))}
  ${td('', removeButton('delw', i, 'Fjern konto', ' data-k="ask"'), 'act-cell')}
</tr>`;
    })
    .join('');

  const homes = w.home
    .map((x, i) => {
      const p = `worth.home.${i}`;
      const eq = (x.v || 0) - (x.l || 0);
      return `<tr>
  ${td('Bolig', textInput(`${p}.n`, x.n, 'Navn på bolig'), 'name-cell')}
  ${td('Verdi', numInput(`${p}.v`, x.v, `Verdi for ${x.n}`))}
  ${td('Lån', numInput(`${p}.l`, x.l, `Lån for ${x.n}`))}
  ${td('Egenkapital', kr(eq), signClass(eq))}
  ${td('', removeButton('delw', i, 'Fjern bolig', ' data-k="home"'), 'act-cell')}
</tr>`;
    })
    .join('');

  return `<div class="row"><h2>Netto formue</h2></div>
<div class="grid g4">
  ${kpi('Netto formue', kr(W.net), W.tax > 0 ? `Etter skatt ved uttak ${kr(W.netTax)}` : historyChange(s) || 'Eiendeler minus gjeld')}
  ${kpi('Likvide midler', kr(W.liq), W.pens > 0 ? `Pensjon (låst) ${kr(W.pens)} kommer i tillegg` : 'Bank, Nordnet, aksjer og fond')}
  ${kpi('Egenkapital i bolig', kr(W.eq), W.hv > 0 ? `Belåningsgrad ${pc((W.hl / W.hv) * 100, 0)}` : 'Ingen bolig lagt inn')}
  ${kpi('Gjeld', kr(W.debt), W.hl > 0 ? `Herav boliglån ${kr(W.hl)}` : '')}
</div>
<div class="card"><div class="row"><h3>Likvid og ikke likvid</h3><span class="muted sm">Buffer ${expenses > 0 ? (buffer / expenses).toLocaleString('nb-NO', { maximumFractionDigits: 1 }) + ' mnd' : '–'} · sparekonto delt på månedlige utgifter</span></div>
  ${stackBar(
    [
      { label: 'Likvide', value: W.liq, color: 'var(--ink)' },
      { label: 'Pensjon', value: W.pens, color: 'var(--muted)' },
      { label: 'Bolig', value: W.hv, color: 'var(--accent)' },
    ],
    W.a,
  )}
  <div class="legend"><span><b style="background:var(--ink)"></b>Likvide midler · ${kr(W.liq)}</span>${
    W.pens > 0 ? `<span><b style="background:var(--muted)"></b>Pensjon, låst · ${kr(W.pens)}</span>` : ''
  }<span><b style="background:var(--accent)"></b>Bolig, ikke likvid · ${kr(W.hv)}</span></div>
</div>
<div class="grid g2">
  <div class="card"><h3>Bank og kontanter</h3>${s.tx.length ? readField('Nordnet', kr(P.total), 'Fordelt på kontoer under') : ''}${list('assets')}${ghostButton('addw', 'Legg til konto', ' data-k="assets"')}</div>
  <div class="card"><h3>Bolig</h3>${table(['Bolig', 'Verdi', 'Lån', 'Egenkapital', ''], homes, { stack: true })}${ghostButton('addw', 'Legg til bolig', ' data-k="home"')}
    <p class="note mt-s">Bolig regnes som ikke likvid. Lånet trekkes fra i netto formue.</p></div>
</div>
${nordnetCard(s, M)}
<div class="card"><div class="row"><h3>${s.tx.length ? 'Andre fondskontoer' : 'Aksjer og fond'}</h3><span class="muted sm">${s.tx.length ? 'Hos andre forvaltere, eller Nordnet-kontoer som ikke er i fila' : 'ASK, IKZ, AF og pensjon. Eller last inn Nordnet-fila under Portefølje'}</span></div>
  ${table(['Konto', 'Type', 'Verdi nå', 'Innskudd', 'Gevinst', 'Aksjeandel', 'Skatt ved uttak', ''], funds, { stack: true })}${ghostButton('addw', 'Legg til konto', ' data-k="ask"')}
  <p class="note mt-s">Skatten følger kontotypen. Aksjesatsen ${pc(t, 2)} endres under Mål.</p>
</div>
<div class="card"><h3>Annen gjeld</h3>${list('debts')}${ghostButton('addw', 'Legg til gjeld', ' data-k="debts"')}</div>
${historyCard(s)}`;
};
