import { esc } from '../format';
import type { NotifyState, Reminder, Support } from '../notify';

export interface NotifyView {
  s: NotifyState;
  support: Support;
  perm: NotificationPermission | 'n/a';
  msg: string;
  busy: boolean;
}

const FREQ: [Reminder['freq'], string][] = [
  ['weekly', 'Hver uke'],
  ['monthly', 'Hver måned'],
  ['daily', 'Hver dag'],
  ['once', 'Én gang'],
];
const DAYS: [number, string][] = [
  [1, 'mandag'],
  [2, 'tirsdag'],
  [3, 'onsdag'],
  [4, 'torsdag'],
  [5, 'fredag'],
  [6, 'lørdag'],
  [0, 'søndag'],
];

const opt = (value: string | number, label: string, current: string | number): string =>
  `<option value="${value}"${String(value) === String(current) ? ' selected' : ''}>${label}</option>`;

function when(r: Reminder, path: string, allowOnce: boolean): string {
  const freq = `<select data-np="${path}.freq" aria-label="Hvor ofte">${FREQ.filter(([k]) => allowOnce || k !== 'once')
    .map(([k, l]) => opt(k, l, r.freq))
    .join('')}</select>`;
  let day = '';
  if (r.freq === 'weekly') day = `<select data-np="${path}.dow" aria-label="Ukedag">${DAYS.map(([k, l]) => opt(k, 'på ' + l, r.dow)).join('')}</select>`;
  if (r.freq === 'monthly')
    day = `<select data-np="${path}.dom" aria-label="Dag i måneden">${Array.from({ length: 28 }, (_, i) => opt(i + 1, `den ${i + 1}.`, r.dom)).join('')}${opt(31, 'siste dag', r.dom)}</select>`;
  if (r.freq === 'once') day = `<input type="date" data-np="${path}.date" value="${esc(r.date)}" aria-label="Dato">`;
  const time = `<input type="time" data-np="${path}.time" value="${esc(r.time)}" aria-label="Klokkeslett" step="300">`;
  return `<div class="when">${freq}${day}<span class="kl">kl.</span>${time}</div>`;
}

function nextText(s: NotifyState, r: Reminder): string {
  if (!r.on) return 'Av';
  const t = s.next[r.id];
  if (t === undefined) return 'Lagres …';
  if (t === null) return r.freq === 'once' ? 'Tidspunktet har passert' : '–';
  const d = new Date(t);
  const day = d.toLocaleDateString('nb-NO', { weekday: 'short', day: 'numeric', month: 'short' });
  return `Neste: ${day} kl. ${d.toLocaleTimeString('nb-NO', { hour: '2-digit', minute: '2-digit' })}`;
}

function reminderRow(s: NotifyState, r: Reminder, path: string, custom: number | null): string {
  const title =
    custom === null
      ? `<div class="rt"><b>${esc(r.title)}</b><small>Åpner Forbruk når du trykker på varselet</small></div>`
      : `<div class="rt"><input type="text" class="name" data-np="${path}.title" value="${esc(r.title)}" maxlength="80" aria-label="Tekst i varselet" placeholder="Hva skal du huskes på?"></div>`;
  return `<div class="rem${r.on ? '' : ' off'}">
<label class="sw"><input type="checkbox" data-np="${path}.on"${r.on ? ' checked' : ''} aria-label="På"><span></span></label>
${title}
${when(r, path, custom !== null)}
<span class="nx">${nextText(s, r)}</span>
${custom !== null ? `<button class="x" data-act="notifyDel" data-i="${custom}" aria-label="Slett påminnelsen">×</button>` : '<span></span>'}
</div>`;
}

export function notifyCard(v: NotifyView): string {
  const { s } = v;
  const msg = v.msg ? `<p class="note" role="status">${esc(v.msg)}</p>` : '';

  if (v.support === 'ios-install') {
    return `<div class="card"><h3>Varsler</h3>
<p class="note">På iPhone og iPad kan Min økonomi bare sende varsler når den er lagt på Hjem-skjermen. Legg den til (se «Installer som app» over), åpne den fra ikonet, og slå på varsler her. Krever iOS 16.4 eller nyere.</p></div>`;
  }
  if (v.support === 'unsupported') {
    return `<div class="card"><h3>Varsler</h3><p class="note">Denne nettleseren støtter ikke push-varsler. Bruk Chrome, Edge, Firefox eller Safari, eller installer appen.</p></div>`;
  }

  if (!s.on) {
    const blocked = v.perm === 'denied';
    return `<div class="card"><h3>Varsler</h3>
<p class="note">Få en påminnelse om å hente tall fra nettbanken, og lag egne påminnelser, for eksempel om husleie, sparing eller å oppdatere formuen. Varslene kommer selv om appen er lukket, og gjelder bare denne enheten.</p>
${blocked ? '<p class="note err">Varsler er blokkert for denne siden. Tillat varsler for gudfaren.github.io i innstillingene til nettleseren eller telefonen først.</p>' : ''}
<p class="actions"><button data-act="notifyOn"${v.busy ? ' disabled' : ''}>${v.busy ? 'Slår på …' : 'Slå på varsler'}</button></p>
${msg}</div>`;
  }

  return `<div class="card notify"><div class="row"><h3>Varsler</h3><span class="pill pos">På</span></div>
<h4>Nettbanken</h4>
${reminderRow(s, s.bank, 'bank', null)}
<h4>Egne påminnelser</h4>
${s.custom.length ? s.custom.map((r, i) => reminderRow(s, r, `custom.${i}`, i)).join('') : '<p class="note">Ingen ennå.</p>'}
<p class="actions"><button class="ghost" data-act="notifyAdd"${s.custom.length >= 15 ? ' disabled' : ''}>+ Ny påminnelse</button></p>
<div class="divider"></div>
<p class="actions"><button class="ghost" data-act="notifyTest">Send testvarsel</button><button class="ghost danger" data-act="notifyOff">Slå av varsler</button></p>
${msg}
<p class="note">Varslene sendes fra serveren til Min økonomi (Cloudflare), så teksten i påminnelsene lagres der. Ikke skriv inn passord, kontonummer eller annet sensitivt.</p></div>`;
}
