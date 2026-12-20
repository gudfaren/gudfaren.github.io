import { esc } from '../format';
import type { SyncStatus } from '../sync';
import type { View } from './context';
import { notifyCard } from './notify';

const TIPS = [
  'Skatt 2026 (Skatteetaten): gevinst og utbytte på aksjer 37,84 %. Renteinntekter og gevinst på rentefond 22 %. På aksjesparekonto (ASK) betaler du først skatt når du tar ut mer enn du har satt inn.',
  'Aksjesparekonto kan bare holde børsnoterte aksjer og aksjefond i EØS. Rentefond kan ikke ligge der.',
  'Under Formue kan du legge inn ASK og andre fondskontoer med innskudd. Da ser du hva skatten blir hvis du tar ut alt i dag.',
  'Kontanter som står på investeringskontoen gir normalt ingen avkastning. Bestem om de skal investeres eller flyttes.',
  'Korte handler i små beløp spises fort av kurtasje. Se kurtasjen din under Portefølje.',
  'Tre spaker flytter mest: sparebeløp, tid i markedet og kostnader. Prøv ulike verdier under Mål og se hva som lukker gapet.',
  'Forventet avkastning på rundt 7 % forutsetter en aksjetung portefølje. Rentefond gir lavere forventet avkastning, så juster ned hvis mye står i renter.',
  'Skal dagens fond gå til boligkjøp, slå av «Bruk dagens portefølje som startkapital» under Mål og sett startkapitalen til 0.',
  'Automatiser sparingen med fast spareavtale dagen etter lønn, og øk beløpet hver gang inntekten øker.',
  'Ha 2–3 måneders utgifter på sparekonto før du øker aksjeandelen, så du slipper å selge i nedgang.',
  'Dette er et regneverktøy, ikke skatte- eller investeringsrådgivning. Satser og regler endres; kontroller mot skatteetaten.no før større uttak.',
];

export function syncLabel(st: SyncStatus): string {
  switch (st.phase) {
    case 'off':
      return 'Lagret i denne nettleseren';
    case 'syncing':
      return 'Synker …';
    case 'ok':
      return `Synket ${new Date(st.last).toLocaleTimeString('nb-NO', { hour: '2-digit', minute: '2-digit' })}`;
    case 'offline':
      return 'Frakoblet, lagret lokalt';
    case 'error':
      return 'Synk feilet';
    default:
      return 'Synk på';
  }
}

function syncCard(st: SyncStatus): string {
  if (!st.code) {
    return `<div class="card sync"><h3>Synk mellom enheter</h3>
<p class="note">Slå på synk for å bruke de samme tallene på mobil, nettbrett og PC. Du får en kode som du skriver inn på de andre enhetene. Dataene krypteres på enheten din før de sendes, så ingen kan lese dem uten koden.</p>
<p class="actions"><button data-act="syncCreate">Slå på synk</button></p>
<div class="divider"><span>eller</span></div>
<label class="note" for="sync-code">Har du allerede en kode fra en annen enhet?</label>
<div class="join"><input type="text" id="sync-code" class="code-in" placeholder="XXXX-XXXX-XXXX-XXXX" autocomplete="off" autocapitalize="characters" spellcheck="false"><button class="ghost" data-act="syncJoin">Koble til</button></div>
<p class="note err" role="status">${esc(st.message)}</p></div>`;
  }
  const kind = st.phase === 'ok' ? 'pos' : st.phase === 'error' ? 'neg' : st.phase === 'offline' ? 'warn' : '';
  return `<div class="card sync"><div class="row"><h3>Synk mellom enheter</h3><span class="pill ${kind}">${syncLabel(st)}</span></div>
<p class="note">Skriv inn denne koden på de andre enhetene dine under Data → Synk.</p>
<div class="code-box"><code id="sync-code-show">${esc(st.code)}</code><button class="ghost" data-act="syncCopy">Kopier</button></div>
<p class="note">Ta vare på koden. Den er det eneste som gir tilgang til dataene, og mister du den, kan ingen hente dem tilbake. Del den bare med deg selv.</p>
${st.message ? `<p class="note err" role="status">${esc(st.message)}</p>` : ''}
<p class="actions"><button class="ghost" data-act="syncNow">Synk nå</button><button class="ghost" data-act="syncOff">Slå av på denne enheten</button><button class="ghost danger" data-act="syncDelete">Slett synkdata</button></p></div>`;
}

function installCard(state: 'prompt' | 'ios' | 'installed' | 'none'): string {
  if (state === 'installed') return '';
  const body =
    state === 'prompt'
      ? '<p class="note">Installer Min økonomi som app. Den får eget ikon, åpner i fullskjerm og virker uten nett.</p><p class="actions"><button data-act="install">Installer appen</button></p>'
      : state === 'ios'
        ? '<p class="note">Legg Min økonomi på Hjem-skjermen: trykk på <b>Del</b>-knappen <span aria-hidden="true">⎋</span> nederst i Safari, og velg <b>Legg til på Hjem-skjerm</b>. Da åpner den i fullskjerm som en egen app.</p>'
        : '<p class="note">Åpne siden i Chrome, Edge eller Safari for å installere den som app. I Chrome finner du «Installer» i adressefeltet eller i menyen.</p>';
  return `<div class="card"><h3>Installer som app</h3>${body}</div>`;
}

export const data: View = ({ sync, dataMsg, install, notify }) =>
  `<div class="row"><h2>Data og tips</h2></div>
${installCard(install)}
${notifyCard(notify)}
${syncCard(sync)}
<div class="card"><h3>Sikkerhetskopi</h3>
<p class="note">Uten synk ligger alt bare i denne nettleseren. Last ned en sikkerhetskopi innimellom, eller for å flytte dataene uten synk.</p>
<p class="actions"><button data-act="export">Last ned sikkerhetskopi</button><label class="btn ghost" for="bak">Gjenopprett fra fil</label><input type="file" id="bak" accept=".json,application/json" class="sr"><button class="ghost danger" data-act="reset">Slett alle data</button></p>
<p class="note" role="status">${esc(dataMsg)}</p></div>
<div class="card"><div class="row"><h3>Tips</h3><button class="ghost" data-act="wzOpen">Vis oppstartsveiviseren</button></div>${TIPS.map((x, i) => `<div class="tip"><span class="n">${String(i + 1).padStart(2, '0')}</span><p>${x}</p></div>`).join('')}</div>`;
