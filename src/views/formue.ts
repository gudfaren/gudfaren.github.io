import { kr, monthLabel, pc, signClass } from '../format';
import { historyChart, stackBar } from '../ui/charts';
import { ghostButton, kpi, numInput, readField, removeButton, table, td, textInput } from '../ui/components';
import type { State } from '../types';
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

  const funds =
    w.ask
      .map((x, i) => {
        const p = `worth.ask.${i}`;
        const gain = (x.v || 0) - (x.dep || 0);
        return `<tr>
  ${td('Konto', textInput(`${p}.n`, x.n, 'Navn på konto'), 'name-cell')}
  ${td('Verdi nå', numInput(`${p}.v`, x.v, `Verdi nå for ${x.n}`))}
  ${td('Innskudd', numInput(`${p}.dep`, x.dep, `Innskudd for ${x.n}`))}
  ${td('Gevinst', kr(gain), signClass(gain))}
  ${td('Skatt ved uttak', kr((Math.max(0, gain) * t) / 100))}
  ${td('', removeButton('delw', i, 'Fjern konto', ' data-k="ask"'), 'act-cell')}
</tr>`;
      })
      .join('') +
    (w.ask.length > 1
      ? `<tr class="sum">${td('Konto', '<b>Sum</b>')}${td('Verdi nå', `<b>${kr(W.ask)}</b>`)}${td('Innskudd', `<b>${kr(W.dep)}</b>`)}${td('Gevinst', `<b>${kr(W.ask - W.dep)}</b>`, signClass(W.ask - W.dep))}${td('Skatt ved uttak', `<b>${kr(W.tax)}</b>`)}${td('', '', 'act-cell')}</tr>`
      : '');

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
  ${kpi('Likvide midler', kr(W.liq), 'Bank, Nordnet, aksjer og fond')}
  ${kpi('Egenkapital i bolig', kr(W.eq), W.hv > 0 ? `Belåningsgrad ${pc((W.hl / W.hv) * 100, 0)}` : 'Ingen bolig lagt inn')}
  ${kpi('Gjeld', kr(W.debt), W.hl > 0 ? `Herav boliglån ${kr(W.hl)}` : '')}
</div>
<div class="card"><div class="row"><h3>Likvid og ikke likvid</h3><span class="muted sm">Buffer ${expenses > 0 ? (buffer / expenses).toLocaleString('nb-NO', { maximumFractionDigits: 1 }) + ' mnd' : '–'} · sparekonto delt på månedlige utgifter</span></div>
  ${stackBar([{ label: 'Likvide', value: W.liq, color: 'var(--ink)' }, { label: 'Bolig', value: W.hv, color: 'var(--accent)' }], W.a)}
  <div class="legend"><span><b style="background:var(--ink)"></b>Likvide midler · ${kr(W.liq)}</span><span><b style="background:var(--accent)"></b>Bolig, ikke likvid · ${kr(W.hv)}</span></div>
</div>
<div class="grid g2">
  <div class="card"><h3>Bank og kontanter</h3>${readField('Nordnet-portefølje', kr(P.total), 'Fra CSV under Portefølje')}${list('assets')}${ghostButton('addw', 'Legg til konto', ' data-k="assets"')}</div>
  <div class="card"><h3>Bolig</h3>${table(['Bolig', 'Verdi', 'Lån', 'Egenkapital', ''], homes, { stack: true })}${ghostButton('addw', 'Legg til bolig', ' data-k="home"')}
    <p class="note mt-s">Bolig regnes som ikke likvid. Lånet trekkes fra i netto formue.</p></div>
</div>
<div class="card"><div class="row"><h3>Aksjer og fond</h3><span class="muted sm">ASK, fondskonto og andre forvaltere</span></div>
  ${table(['Konto', 'Verdi nå', 'Innskudd', 'Gevinst', 'Skatt ved uttak', ''], funds, { stack: true })}${ghostButton('addw', 'Legg til konto', ' data-k="ask"')}
  <p class="note mt-s">Innskuddene kan tas ut skattefritt. Skatten er gevinsten × ${pc(t, 2)}, satsen for aksjer (endres under Mål). Rentefond skattes med 22 %. Skjermingsfradrag er ikke med, så tallet er litt forsiktig.</p>
</div>
<div class="card"><h3>Annen gjeld</h3>${list('debts')}${ghostButton('addw', 'Legg til gjeld', ' data-k="debts"')}</div>
${historyCard(s)}`;
};
