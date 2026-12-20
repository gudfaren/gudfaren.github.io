import { esc, kr } from '../format';
import { field } from '../ui/components';
import type { State } from '../types';

export const WIZARD_STEPS = 6;

export interface WizardContext {
  step: number;
  s: State;
  csvMsg: string;
  bankMsg: string;
  syncMsg: string;
  install: 'prompt' | 'ios' | 'installed' | 'none';
}

const dots = (step: number): string =>
  `<div class="wz-dots" aria-hidden="true">${Array.from({ length: WIZARD_STEPS }, (_, i) => `<span${i === step ? ' class="on"' : i < step ? ' class="done"' : ''}></span>`).join('')}</div>`;

function nav(step: number, next = 'Neste'): string {
  return `<div class="wz-nav">
  ${step > 0 ? '<button class="ghost" data-act="wzBack">Tilbake</button>' : '<span></span>'}
  <button data-act="wzNext">${next}</button>
</div>`;
}

function welcome(c: WizardContext): string {
  return `<p class="wz-kicker">Velkommen</p>
<h2 id="wz-title" tabindex="-1">Få oversikt over økonomien din</h2>
<p class="wz-lead">Min økonomi samler budsjett, forbruk fra nettbanken, fondene på Nordnet, formue og sparemål på ett sted. Det tar et par minutter å komme i gang.</p>
<ul class="wz-list">
  <li><b>Budsjett og forbruk</b> – se hva pengene faktisk går til, rett fra Nordea-fila</li>
  <li><b>Portefølje og formue</b> – fond, kontoer og bolig, med skatt ved uttak</li>
  <li><b>Mål</b> – hvor mye du må spare for å nå målet ditt</li>
</ul>
<p class="note">Alt lagres bare i denne nettleseren. Ingen konto, ingen innlogging.</p>
${nav(0, 'Kom i gang')}
<details class="wz-sync"><summary>Har du brukt Min økonomi på en annen enhet?</summary>
  <p class="note">Skriv inn synkkoden fra Data → Synk på den andre enheten, så hentes alt hit.</p>
  <div class="join"><input type="text" id="sync-code-w" class="code-in" placeholder="XXXX-XXXX-XXXX-XXXX" autocomplete="off" autocapitalize="characters" spellcheck="false"><button class="ghost" data-act="wzJoin">Koble til</button></div>
  ${c.syncMsg ? `<p class="note err" role="status">${esc(c.syncMsg)}</p>` : ''}
</details>`;
}

function income(c: WizardContext): string {
  const b = c.s.budget;
  return `<p class="wz-kicker">Steg 1 av 4 · Inntekt</p>
<h2 id="wz-title" tabindex="-1">Hva kommer inn hver måned?</h2>
<p class="wz-lead">Brukes til budsjettet. Skriv det du får utbetalt etter skatt. Du kan endre alt senere under Budsjett.</p>
<div class="wz-fields">
  ${field('Netto lønn', 'budget.netto', b.netto, 'Utbetalt etter skatt', 'kr / mnd')}
  ${field('Stipend og lån', 'budget.stipend', b.stipend, 'Fra Lånekassen', 'kr / mnd')}
  ${field('Leieinntekter', 'budget.leie', b.leie, '', 'kr / mnd')}
  ${field('Andre inntekter', 'budget.andre', b.andre, '', 'kr / mnd')}
</div>
${nav(1)}`;
}

function goals(c: WizardContext): string {
  const g = c.s.goal;
  return `<p class="wz-kicker">Steg 2 av 4 · Mål</p>
<h2 id="wz-title" tabindex="-1">Hva sparer du mot?</h2>
<p class="wz-lead">Et langsiktig mål, for eksempel en sum på fondskontoen når du blir en viss alder. Siden regner ut hva du må spare per måned.</p>
<div class="wz-fields">
  ${field('Fødselsår', 'goal.born', g.born)}
  ${field('Alder når målet skal nås', 'goal.age', g.age, '', 'år')}
  ${field('Målbeløp', 'goal.target', g.target, 'I dagens kroner', 'kr')}
</div>
${nav(2)}`;
}

function wealth(c: WizardContext): string {
  const w = c.s.worth;
  const at = (k: 'assets' | 'debts', i: number, label: string, hint = ''): string =>
    w[k][i] ? field(label, `worth.${k}.${i}.v`, w[k][i]!.v, hint, 'kr') : '';
  return `<p class="wz-kicker">Steg 3 av 4 · Formue</p>
<h2 id="wz-title" tabindex="-1">Hva har du, og hva skylder du?</h2>
<p class="wz-lead">Omtrentlige tall holder. Fond og aksjer på Nordnet kommer i neste steg.</p>
<div class="wz-fields">
  ${at('assets', 0, 'Brukskonto')}
  ${at('assets', 1, 'Sparekonto / buffer')}
  ${at('debts', 0, 'Studielån', 'Restgjeld i Lånekassen')}
  ${at('debts', 1, 'Kredittkort')}
  ${w.home[0] ? field('Bolig, verdi', 'worth.home.0.v', w.home[0].v, 'La stå tomt hvis du leier', 'kr') + field('Boliglån', 'worth.home.0.l', w.home[0].l, '', 'kr') : ''}
</div>
${nav(3)}`;
}

function imports(c: WizardContext): string {
  const hasTx = c.s.tx.length > 0;
  const hasBank = c.s.bank.tx.length > 0;
  return `<p class="wz-kicker">Steg 4 av 4 · Importer</p>
<h2 id="wz-title" tabindex="-1">Hent tallene fra banken</h2>
<p class="wz-lead">Begge deler er valgfrie, og du kan gjøre det senere. Filene leses bare her i nettleseren.</p>
<div class="wz-import">
  <div><b>Nordnet</b> <span class="muted sm">fond, aksjer og kontoer</span>
    <p class="note">Logg inn på nordnet.no → Mine sider → Kontooversikt → Transaksjoner. Velg hele perioden og trykk «Eksporter». Har du flere kontoer (ASK, IKZ, AF), skilles de automatisk.</p>
    <label class="btn${hasTx ? ' ghost' : ''}" for="csv-w">${hasTx ? 'Last inn ny fil' : 'Velg Nordnet-fil'}</label><input type="file" id="csv-w" accept=".csv,text/csv" class="sr">
    ${c.csvMsg ? `<p class="note pos-t" role="status">${esc(c.csvMsg)}</p>` : ''}
  </div>
  <div><b>Nordea</b> <span class="muted sm">forbruk og budsjett</span>
    <p class="note">Logg inn i nettbanken, åpne brukskontoen og eksporter transaksjonene som CSV. Velg gjerne de siste månedene.</p>
    <label class="btn${hasBank ? ' ghost' : ''}" for="bankcsv-w">${hasBank ? 'Last inn ny fil' : 'Velg Nordea-fil'}</label><input type="file" id="bankcsv-w" accept=".csv,text/csv" class="sr">
    ${c.bankMsg ? `<p class="note pos-t" role="status">${esc(c.bankMsg)}</p>` : ''}
  </div>
</div>
${nav(4, hasTx || hasBank ? 'Neste' : 'Hopp over')}`;
}

function done(c: WizardContext): string {
  const s = c.s;
  const income = s.budget.netto + s.budget.stipend + s.budget.leie + s.budget.andre;
  const installTip =
    c.install === 'prompt'
      ? '<li><b>Installer som app</b> – eget ikon og virker uten nett. <button class="link" data-act="install">Installer nå</button></li>'
      : c.install === 'ios'
        ? '<li><b>Legg på Hjem-skjermen</b> – trykk Del → «Legg til på Hjem-skjerm» i Safari.</li>'
        : '';
  return `<p class="wz-kicker">Ferdig</p>
<h2 id="wz-title" tabindex="-1">Klar!</h2>
<p class="wz-lead">${income > 0 ? `Budsjettet er satt opp ut fra ${kr(income)} i månedlig inntekt. ` : ''}Under Oversikt ser du det viktigste samlet. Alt kan endres når som helst.</p>
<ul class="wz-list">
  ${installTip}
  <li><b>Påminnelser</b> – få varsel når det er tid for å hente nye tall fra nettbanken. Slås på under Data.</li>
  <li><b>Synk</b> – bruk de samme tallene på mobil og PC. Slås på under Data.</li>
</ul>
${nav(5, 'Gå til oversikten')}`;
}

const STEPS = [welcome, income, goals, wealth, imports, done];

export function wizard(c: WizardContext): string {
  const step = Math.min(Math.max(0, c.step), WIZARD_STEPS - 1);
  return `<div class="wz-back" data-act="wzBackdrop"></div>
<div class="wz" role="dialog" aria-modal="true" aria-labelledby="wz-title">
  <div class="wz-top">${dots(step)}<button class="x" data-act="wzClose" aria-label="Lukk veiviseren">×</button></div>
  <div class="wz-body">${STEPS[step]!(c).replace(/<input (?=[^>]*data-p=)/g, '<input enterkeyhint="next" ')}</div>
</div>`;
}
