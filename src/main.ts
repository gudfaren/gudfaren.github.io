import './styles.css';
import morphdom from 'morphdom';
import { categorizeWithAI } from './bank/categorize';
import { mergeBankTx, parseNordeaCsv } from './bank/nordea';
import { initPwa, installState, promptInstall } from './pwa';
import { beginCharts, mountCharts } from './ui/charts';
import { ask } from './ui/dialog';
import * as notify from './notify';
import { budget, switchBudgetMode } from './calc/budget';
import { goal } from './calc/goal';
import { portfolio } from './calc/portfolio';
import { snapshot, worth } from './calc/worth';
import { parseNordnetCsv } from './csv';
import { esc, liveFormat, NO_GROUPING, parseNum } from './format';
import { clearLocal, defaults, loadLocal, normalize, saveLocal, setPath } from './state';
import { normalizeCode, SYNC_URL, SyncEngine, type SyncStatus } from './sync';
import type { Model, State } from './types';
import { budsjett } from './views/budsjett';
import type { View, ViewContext } from './views/context';
import { data, syncLabel } from './views/data';
import { forbruk } from './views/forbruk';
import { wizard, WIZARD_STEPS } from './views/wizard';
import { formue } from './views/formue';
import { maal } from './views/maal';
import { oversikt } from './views/oversikt';
import { portefolje } from './views/portefolje';

type Theme = 'system' | 'light' | 'dark';

const TABS: [string, string, View][] = [
  ['oversikt', 'Oversikt', oversikt],
  ['portefolje', 'Portefølje', portefolje],
  ['budsjett', 'Budsjett', budsjett],
  ['forbruk', 'Forbruk', forbruk],
  ['maal', 'Mål', maal],
  ['formue', 'Formue', formue],
  ['data', 'Data', data],
];
const ALIASES: Record<string, string> = { tips: 'data' };

let S: State = loadLocal();
let csvMsg = '';
let dataMsg = '';
let bankMsg = '';
let lastView = '';
let theme: Theme = 'system';

/* ---------- Oppstartsveiviser ---------- */

const WIZARD_KEY = 'oko-start';

/** Første gang: ingen data, ingen synk, og veiviseren er ikke fullført eller lukket før. */
function firstVisit(): boolean {
  try {
    return localStorage.getItem(WIZARD_KEY) !== '1' && S.ts === 0 && !localStorage.getItem('oko-sync');
  } catch {
    return false;
  }
}

let wiz: number | null = firstVisit() ? 0 : null;
let wizFocus = wiz !== null;

function closeWizard(toOverview: boolean): void {
  wiz = null;
  try {
    localStorage.setItem(WIZARD_KEY, '1');
  } catch {
    /* ignorert */
  }
  if (toOverview && location.hash !== '#oversikt') location.hash = 'oversikt';
}

function setWizard(step: number): void {
  wiz = step;
  wizFocus = true;
}

const root = document.getElementById('root')!;

const sync = new SyncEngine({
  getState: () => S,
  applyRemote: (d) => {
    S = normalize(d);
    saveLocal(S);
    render();
  },
  onStatus: () => renderStatus(),
});

/* ---------- Tema ---------- */

try {
  theme = (localStorage.getItem('oko-theme') as Theme) || 'system';
} catch {
  /* ignorert */
}

function applyTheme(): void {
  const r = document.documentElement;
  if (theme === 'system') r.removeAttribute('data-theme');
  else r.setAttribute('data-theme', theme);
  const dark = theme === 'dark' || (theme === 'system' && matchMedia('(prefers-color-scheme: dark)').matches);
  // Begge theme-color-taggene settes, så statuslinjen følger valgt tema og ikke bare systemet
  document.querySelectorAll('meta[name="theme-color"]').forEach((m) => {
    m.removeAttribute('media');
    m.setAttribute('content', dark ? '#17171A' : '#FFFFFF');
  });
}

/* ---------- Modell og lagring ---------- */

function model(): Model {
  const P = portfolio(S);
  const B = budget(S);
  const G = goal(S, P, B);
  const W = worth(S, P);
  return { P, B, G, W };
}

/** Kalles etter hver endring: lagrer lokalt, logger månedens formue og planlegger synk. */
function touch(): void {
  snapshot(S, worth(S, portfolio(S)));
  S.ts = Date.now();
  if (!saveLocal(S)) dataMsg = 'Kunne ikke lagre. Nettleseren blokkerer lagring, for eksempel i privat modus.';
  sync.schedulePush();
}

/* ---------- Visning ---------- */

function currentView(): string {
  const h = location.hash.replace('#', '');
  const key = ALIASES[h] ?? h;
  return TABS.some(([k]) => k === key) ? key : 'oversikt';
}

function statusText(st: SyncStatus): string {
  return st.code ? syncLabel(st) : 'Lagret i nettleseren';
}

function renderStatus(): void {
  const st = sync.current;
  const el = document.getElementById('status');
  if (el) {
    el.textContent = statusText(st);
    el.dataset.phase = st.code ? st.phase : 'local';
  }
  if (currentView() === 'data') render();
}

let rendering = false;
let renderAgain = false;

function render(): void {
  // Fjernes et felt med fokus under omtegning, kan nettleseren sende «change»/«blur»
  // som ber om en ny omtegning midt i den forrige. Den tas da rett etterpå.
  if (rendering) {
    renderAgain = true;
    return;
  }
  rendering = true;
  try {
    renderNow();
  } finally {
    rendering = false;
  }
  if (renderAgain) {
    renderAgain = false;
    queueMicrotask(render);
  }
}

function renderNow(): void {
  const v = currentView();
  const ctx: ViewContext = { s: S, M: model(), csvMsg, dataMsg, bankMsg, sync: sync.current, install: installState(),
    notify: { s: notify.N, support: notify.support(), perm: notify.permission(), msg: notify.notifyMsg, busy: notify.isBusy() },
  };
  const view = TABS.find(([k]) => k === v)![2];
  const st = sync.current;

  beginCharts();
  const html = `<header><div class="bar">
  <a class="mark" href="#oversikt" aria-label="Min økonomi">økonomi.</a>
  <nav aria-label="Faner">${TABS.map(([k, label]) => `<a href="#${k}"${k === v ? ' class="on" aria-current="page"' : ''}>${label}</a>`).join('')}</nav>
  <div class="tools">
    <div class="theme seg" role="group" aria-label="Fargemodus">${(
      [
        ['system', 'Auto'],
        ['light', 'Lys'],
        ['dark', 'Mørk'],
      ] as const
    )
      .map(([k, l]) => `<button data-act="theme" data-k="${k}"${theme === k ? ' class="on" aria-pressed="true"' : ''}>${l}</button>`)
      .join('')}</div>
    <span class="status" id="status" role="status" data-phase="${st.code ? st.phase : 'local'}">${esc(statusText(st))}</span>
  </div>
</div></header>
<main>${view(ctx)}</main>
${wiz !== null ? wizard({ step: wiz, s: S, csvMsg, bankMsg, syncMsg: st.message, install: installState() }) : ''}
<footer>Alle data lagres i din egen nettleser${st.code ? ' og synkes kryptert mellom enhetene dine' : ''}. Regneverktøy, ikke finansiell rådgivning.</footer>`;

  // Oppdaterer bare det som er endret, så feltet du skriver i beholder fokus, markør og tastatur
  const next = document.createElement('div');
  next.id = 'root';
  next.innerHTML = html;
  morphdom(root, next, {
    onBeforeElUpdated(from, to) {
      // Sammenklappbare seksjoner beholder åpen/lukket tilstand når siden tegnes på nytt
      if (from instanceof HTMLDetailsElement && to instanceof HTMLDetailsElement) to.open = from.open;
      // Grafene eier sitt eget canvas; Chart.js oppdaterer innholdet i mountCharts()
      if (from instanceof HTMLCanvasElement && to instanceof HTMLCanvasElement && from.dataset.chart === to.dataset.chart) {
        from.setAttribute('aria-label', to.getAttribute('aria-label') ?? '');
        return false;
      }
      if (from === document.activeElement && (from instanceof HTMLInputElement || from instanceof HTMLSelectElement)) {
        if (from instanceof HTMLInputElement && to instanceof HTMLInputElement && from.type !== 'checkbox') to.value = from.value;
      }
      return true;
    },
  });

  mountCharts();
  document.documentElement.classList.toggle('wz-open', wiz !== null);
  keyboardOverlay(wiz !== null);
  if (wiz !== null && wizFocus) {
    wizFocus = false;
    // På mobil får overskriften fokus, så tastaturet ikke spretter opp av seg selv for hvert steg
    const first = isTouch
      ? document.querySelector<HTMLElement>('#wz-title')
      : document.querySelector<HTMLElement>('.wz-body input[data-p], .wz-body [data-act="wzNext"]');
    first?.focus({ preventScroll: true });
    document.querySelector('.wz-body')?.scrollTo(0, 0);
  }

  if (v !== lastView) {
    lastView = v;
    document.querySelector('nav a.on')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }
}

/* ---------- Hendelser ---------- */

function onChange(e: Event): void {
  const el = e.target as HTMLInputElement;
  if (el.id === 'csv' || el.id === 'csv-w') return void importCsv(el);
  if (el.id === 'bak') return void importBackup(el);
  if (el.id === 'bankcsv' || el.id === 'bankcsv-w') return void importBank(el);
  if ((el as HTMLElement).dataset.np) {
    notify.setFromInput(el);
    notify.schedulePush(SYNC_URL, render);
    return render();
  }
  const actChange = (el as HTMLElement).dataset.actChange;
  if (actChange === 'setcat') {
    const key = el.dataset.k!;
    if (el.value) S.bank.rules[key] = el.value;
    else delete S.bank.rules[key];
    touch();
    return render();
  }
  if (actChange === 'spendmonth') {
    S.ui.spendMonth = el.value;
    return render();
  }
  const path = el.dataset.p;
  if (!path) return;
  clearTimeout(inputTimer);

  let value: unknown;
  if (el.type === 'checkbox') value = el.checked;
  else if (el.dataset.t === 's') value = el.value;
  else if (el.dataset.opt && el.value.trim() === '') value = null;
  else value = parseNum(el.value);

  setPath(S, path, value);
  touch();
  render();
}

let inputTimer: ReturnType<typeof setTimeout> | undefined;

/** Oppdaterer tall og grafer mens du skriver, uten at du må trykke Enter eller forlate feltet. */
function onInput(e: Event): void {
  const el = e.target as HTMLInputElement;
  if (el instanceof HTMLInputElement && el.dataset.np && el.type === 'text') {
    notify.setFromInput(el);
    notify.schedulePush(SYNC_URL, render);
    return;
  }
  if (!(el instanceof HTMLInputElement) || !el.dataset.p || el.type === 'checkbox' || el.type === 'month' || el.type === 'file') return;
  if (el.getAttribute('inputmode') === 'decimal' && !NO_GROUPING.test(el.dataset.p)) liveFormat(el);
  clearTimeout(inputTimer);
  inputTimer = setTimeout(() => commit(el), 250);
}

function commit(el: HTMLInputElement): void {
  const path = el.dataset.p;
  if (!path || !el.isConnected) return;
  let value: unknown;
  if (el.dataset.t === 's') value = el.value;
  else if (el.dataset.opt && el.value.trim() === '') value = null;
  else {
    // Et tall som er halvveis skrevet («7,» eller «-») lagres ikke før det er gyldig
    if (/^[-,]?$/.test(el.value.trim().replace(/\s/g, '')) && !el.dataset.opt) return;
    value = parseNum(el.value);
  }
  setPath(S, path, value);
  touch();
  render();
}

async function onClick(e: Event): Promise<void> {
  const b = (e.target as HTMLElement).closest<HTMLElement>('[data-act]');
  if (!b) return;
  const act = b.dataset.act!;
  const i = Number(b.dataset.i);
  const k = b.dataset.k ?? '';

  switch (act) {
    case 'theme':
      theme = k as Theme;
      try {
        localStorage.setItem('oko-theme', theme);
      } catch {
        /* ignorert */
      }
      applyTheme();
      return render();
    case 'alltx':
      S.ui.allTx = !S.ui.allTx;
      return render();
    case 'bmode':
      switchBudgetMode(S, k as 'pct' | 'kr');
      break;
    case 'addcat':
      S.budget.cats.push({ n: 'Ny post', p: 0, k: 0 });
      break;
    case 'delcat': {
      S.budget.cats.splice(i, 1);
      // Flytter faktisk forbruk slik at det følger postene etter den som ble fjernet
      for (const m of Object.keys(S.budget.actual)) {
        const old = S.budget.actual[m]!;
        const next: Record<number, number> = {};
        for (const [key, val] of Object.entries(old)) {
          const n = Number(key);
          if (n < i) next[n] = val;
          else if (n > i) next[n - 1] = val;
        }
        S.budget.actual[m] = next;
      }
      break;
    }
    case 'addw':
      if (k === 'ask') S.worth.ask.push({ n: 'Ny konto', v: 0, dep: 0, t: 'ASK' });
      else if (k === 'home') S.worth.home.push({ n: 'Bolig', v: 0, l: 0 });
      else if (k === 'assets' || k === 'debts') S.worth[k].push({ n: 'Ny linje', v: 0 });
      break;
    case 'delw':
      if (k === 'ask' || k === 'home' || k === 'assets' || k === 'debts') S.worth[k].splice(i, 1);
      break;
    case 'delhist':
      S.hist.splice(i, 1);
      break;
    case 'addsave': {
      const d = new Date();
      d.setMonth(d.getMonth() + 12);
      S.saves.push({ n: 'Nytt sparemål', t: 0, h: 0, d: d.toISOString().slice(0, 7) });
      break;
    }
    case 'delsave':
      S.saves.splice(i, 1);
      break;
    case 'export':
      return exportBackup();
    case 'wzNext':
      if (wiz === null) return;
      if (wiz >= WIZARD_STEPS - 1) closeWizard(true);
      else setWizard(wiz + 1);
      return render();
    case 'wzBack':
      if (wiz) setWizard(wiz - 1);
      return render();
    case 'wzClose':
    case 'wzBackdrop':
      closeWizard(false);
      return render();
    case 'wzOpen':
      setWizard(0);
      return render();
    case 'wzJoin': {
      const input = (document.getElementById('sync-code-w') as HTMLInputElement | null)?.value ?? '';
      if (!normalizeCode(input)) {
        sync.note('Koden må ha 16 tegn, for eksempel ABCD-EFGH-JKMN-PQRS.');
        return render();
      }
      busyButton(b, 'Kobler til …');
      await runSync(() => sync.join(input));
      if (sync.current.code) closeWizard(true);
      return render();
    }
    case 'notifyOn': {
      const done = notify.enable(SYNC_URL);
      render();
      await done;
      return render();
    }
    case 'notifyOff':
      if (!(await ask({ title: 'Slå av varsler?', body: 'Alle påminnelser stoppes på denne enheten.', ok: 'Slå av', danger: true }))) return;
      await notify.disable(SYNC_URL);
      return render();
    case 'notifyTest':
      b.setAttribute('disabled', '');
      await notify.sendTest(SYNC_URL);
      return render();
    case 'notifyAdd':
      notify.addCustom();
      notify.schedulePush(SYNC_URL, render);
      render();
      // Markerer teksten i den nye påminnelsen så du kan skrive rett inn
      document.querySelector<HTMLInputElement>(`[data-np="custom.${notify.N.custom.length - 1}.title"]`)?.select();
      return;
    case 'notifyDel':
      notify.removeCustom(i);
      notify.schedulePush(SYNC_URL, render);
      return render();
    case 'install':
      await promptInstall();
      return render();
    case 'allhelp':
      S.ui.allHelp = !S.ui.allHelp;
      return render();
    case 'allbanktx':
      S.ui.allBankTx = !S.ui.allBankTx;
      return render();
    case 'bankclear':
      if (!(await ask({ title: 'Slette banktransaksjonene?', body: 'Alle importerte transaksjoner fra nettbanken fjernes. Kategoriene du har valgt for mottakerne beholdes.', ok: 'Slett', danger: true }))) return;
      S.bank.tx = [];
      bankMsg = 'Banktransaksjonene er slettet.';
      break;
    case 'bankai': {
      b.setAttribute('disabled', '');
      b.textContent = 'Kategoriserer …';
      try {
        const n = await categorizeWithAI(S, SYNC_URL, (done, total) => (b.textContent = `Kategoriserer … ${done} av ${total}`));
        bankMsg = `AI foreslo kategori for ${n} mottakere. Sjekk forslagene merket «AI» under Alle mottakere.`;
      } catch (err) {
        bankMsg = err instanceof Error ? err.message : 'AI-kategoriseringen feilet.';
      }
      break;
    }
    case 'reset': {
      const synced = !!sync.current.code;
      if (
        !(await ask({
          title: 'Slette alle data på denne enheten?',
          body: `Tall, filer, påminnelser og innstillinger fjernes, og du starter på nytt med veiviseren.${
            synced ? ' Enheten kobles fra synk, men dataene på de andre enhetene og på serveren beholdes, så du kan koble til igjen med koden.' : ' Dette kan ikke angres uten sikkerhetskopi.'
          }`,
          ok: 'Slett alt',
          danger: true,
        }))
      )
        return;
      // Påminnelser slås av også hos serveren, ellers fortsetter varslene etter at alt er slettet
      if (notify.N.on || notify.N.id) await notify.disable(SYNC_URL);
      // Kobles fra i stedet for å synke en tom tilstand, som ville tømt de andre enhetene
      if (synced) sync.disable();
      clearLocal();
      try {
        localStorage.removeItem(WIZARD_KEY);
      } catch {
        /* ignorert */
      }
      notify.resetNotify();
      S = defaults();
      csvMsg = bankMsg = dataMsg = '';
      location.hash = 'oversikt';
      setWizard(0);
      return render();
    }
    case 'syncCreate':
      return runSync(async () => {
        await sync.create();
      });
    case 'syncJoin': {
      const input = (document.getElementById('sync-code') as HTMLInputElement | null)?.value ?? '';
      if (!normalizeCode(input)) {
        sync.note('Koden må ha 16 tegn, for eksempel ABCD-EFGH-JKMN-PQRS.');
        return render();
      }
      const hasData = S.ts > 0;
      if (hasData && !(await ask({ title: 'Erstatte dataene her?', body: 'Dataene på denne enheten byttes ut med dataene som er synket med koden.', ok: 'Koble til' }))) return;
      busyButton(b, 'Kobler til …');
      return runSync(() => sync.join(input));
    }
    case 'syncNow':
      return runSync(() => sync.sync());
    case 'syncCopy':
      try {
        await navigator.clipboard.writeText(sync.current.code ?? '');
        b.textContent = 'Kopiert';
        setTimeout(() => (b.textContent = 'Kopier'), 1500);
      } catch {
        const range = document.createRange();
        range.selectNodeContents(document.getElementById('sync-code-show')!);
        getSelection()?.removeAllRanges();
        getSelection()?.addRange(range);
      }
      return;
    case 'syncOff':
      if (!(await ask({ title: 'Slå av synk på denne enheten?', body: 'Dataene her og på serveren beholdes, og du kan koble til igjen med koden.', ok: 'Slå av' }))) return;
      sync.disable();
      return render();
    case 'syncDelete':
      if (!(await ask({ title: 'Slette synkdataene på serveren?', body: 'Andre enheter slutter å synke, men dataene som ligger på hver enhet beholdes.', ok: 'Slett synkdata', danger: true }))) return;
      busyButton(b, 'Sletter …');
      return runSync(() => sync.destroy());
    default:
      return;
  }
  touch();
  render();
}

/** Viser at en knapp jobber, til siden tegnes på nytt. */
function busyButton(b: HTMLElement, text: string): void {
  b.setAttribute('disabled', '');
  b.textContent = text;
}

async function runSync(task: () => Promise<void>): Promise<void> {
  try {
    await task();
  } catch (e) {
    sync.note(e instanceof Error ? e.message : 'Noe gikk galt.');
  }
  render();
}

function exportBackup(): void {
  const blob = new Blob([JSON.stringify(S, null, 1)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `min-okonomi-${new Date().toISOString().slice(0, 10)}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  dataMsg = 'Sikkerhetskopien er lastet ned.';
  render();
}

async function importBackup(el: HTMLInputElement): Promise<void> {
  const f = el.files?.[0];
  el.value = '';
  if (!f) return;
  try {
    const d = JSON.parse(await f.text());
    if (!d || typeof d !== 'object' || !d.budget || !d.goal) throw new Error();
    S = normalize(d);
    touch();
    dataMsg = `Dataene er gjenopprettet fra ${f.name}.`;
  } catch {
    dataMsg = 'Filen er ikke en gyldig sikkerhetskopi fra denne siden.';
  }
  render();
}

async function importBank(el: HTMLInputElement): Promise<void> {
  const f = el.files?.[0];
  el.value = '';
  if (!f) return;
  try {
    const { tx, skipped } = parseNordeaCsv(await f.text());
    const merged = mergeBankTx(S.bank.tx, tx);
    S.bank.tx = merged.tx;
    S.ui.spendMonth = undefined;
    bankMsg = `${merged.added} nye transaksjoner lest inn fra ${f.name}${merged.added < tx.length ? `, ${tx.length - merged.added} fantes fra før` : ''}${skipped ? `. ${skipped} reserverte ble hoppet over` : ''}.`;
    touch();
  } catch (err) {
    bankMsg = 'Kunne ikke lese filen. ' + (err instanceof Error ? err.message : '');
  }
  render();
}

async function importCsv(el: HTMLInputElement): Promise<void> {
  const f = el.files?.[0];
  el.value = '';
  if (!f) return;
  try {
    S.tx = parseNordnetCsv(await f.arrayBuffer());
    const accts = new Set(S.tx.map((t) => t.acct ?? '')).size;
    csvMsg = `${S.tx.length} transaksjoner lest inn fra ${f.name}${accts > 1 ? `, fordelt på ${accts} kontoer. Sjekk kontotypene under Formue` : ''}.`;
    touch();
  } catch (err) {
    csvMsg = 'Kunne ikke lese filen. ' + (err instanceof Error ? err.message : '');
  }
  render();
}

/* ---------- Oppstart ---------- */

document.addEventListener('change', onChange);
document.addEventListener('input', onInput);
// Markerer innholdet når et tallfelt får fokus, så man kan skrive over det direkte (også på mobil)
/* ---------- Tastatur på mobil ---------- */

const isTouch = matchMedia('(pointer: coarse)').matches;

/**
 * Holder veiviseren over tastaturet. iOS Safari krymper bare det synlige området (visualViewport)
 * når tastaturet kommer opp, så faste elementer nederst blir liggende bak tastaturet.
 * Høyden på tastaturet og det synlige området legges i CSS-variabler som veiviseren bruker.
 */
interface VirtualKeyboard extends EventTarget {
  overlaysContent: boolean;
  boundingRect: DOMRect;
}
const vk = (navigator as Navigator & { virtualKeyboard?: VirtualKeyboard }).virtualKeyboard;
/** Chrome på Android (også installert som app) har et eget API som gir nøyaktig tastaturhøyde. */
const useVk = !!vk && /Android/i.test(navigator.userAgent);

function applyKeyboard(kb: number, visible: number): void {
  const st = document.documentElement.style;
  st.setProperty('--kb', `${kb}px`);
  st.setProperty('--vvh', `${visible}px`);
  const open = kb > 80;
  document.documentElement.classList.toggle('kb-open', open);
  if (open) requestAnimationFrame(revealFocused);
}

function syncViewport(): void {
  // Når tastatur-API-et styrer (veiviseren er åpen på Android), kommer høyden fra geometrychange
  if (useVk && vk!.overlaysContent) return;
  const vv = window.visualViewport;
  if (!vv) return;
  applyKeyboard(Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop)), Math.round(vv.height));
}

/**
 * Android som installert app endrer synlig høyde og sidehøyde i hver sin hendelse, ofte litt etter hverandre.
 * Måles bare den første, blir veiviseren løftet dobbelt. Derfor måles det på nytt etter at alt har satt seg.
 */
let settleTimer: ReturnType<typeof setTimeout> | undefined;
function syncViewportSettled(): void {
  syncViewport();
  clearTimeout(settleTimer);
  settleTimer = setTimeout(syncViewport, 150);
  setTimeout(syncViewport, 400);
}

/** Lar tastaturet legge seg over innholdet mens veiviseren er åpen, og måler det nøyaktig. */
function keyboardOverlay(on: boolean): void {
  if (!useVk || vk!.overlaysContent === on) return;
  vk!.overlaysContent = on;
  if (!on) syncViewportSettled();
}

vk?.addEventListener('geometrychange', () => {
  if (!useVk || !vk.overlaysContent) return;
  const kb = Math.round(vk.boundingRect.height);
  applyKeyboard(kb, Math.round(window.innerHeight - kb));
});

/** Ruller feltet du skriver i fram i veiviseren, over knappene nederst. */
function revealFocused(): void {
  const el = document.activeElement as HTMLElement | null;
  const body = el?.closest('.wz-body');
  if (!el || !body || !(el instanceof HTMLInputElement || el instanceof HTMLSelectElement)) return;
  const nav = body.querySelector<HTMLElement>('.wz-nav');
  const b = body.getBoundingClientRect();
  const r = el.getBoundingClientRect();
  const bottom = b.bottom - (nav?.offsetHeight ?? 0) - 12;
  if (r.bottom > bottom) body.scrollBy({ top: r.bottom - bottom, behavior: 'smooth' });
  else if (r.top < b.top + 12) body.scrollBy({ top: r.top - b.top - 12, behavior: 'smooth' });
}

window.visualViewport?.addEventListener('resize', syncViewportSettled);
window.visualViewport?.addEventListener('scroll', syncViewport);
window.addEventListener('resize', syncViewportSettled);
window.addEventListener('orientationchange', syncViewportSettled);
syncViewport();

document.addEventListener('focusin', (e) => {
  if ((e.target as HTMLElement).closest?.('.wz-body')) setTimeout(revealFocused, 320);
});

document.addEventListener('focusin', (e) => {
  const el = e.target as HTMLInputElement;
  if (el instanceof HTMLInputElement && el.getAttribute('inputmode') === 'decimal' && el.value) {
    const v = el.value;
    el.select();
    // iOS fjerner markeringen rett etter fokus, så den settes igjen hvis brukeren ikke har begynt å skrive
    setTimeout(() => {
      if (document.activeElement === el && el.value === v) el.select();
    }, 0);
  }
});
document.addEventListener('click', (e) => void onClick(e));
document.addEventListener('keydown', (e) => {
  const el = e.target as HTMLElement;
  if (e.key === 'Escape' && wiz !== null) {
    closeWizard(false);
    render();
  } else if (e.key === 'Enter' && el.id === 'sync-code-w') {
    e.preventDefault();
    document.querySelector<HTMLButtonElement>('[data-act="wzJoin"]')?.click();
  } else if (e.key === 'Enter' && el.id === 'sync-code') {
    e.preventDefault();
    document.querySelector<HTMLButtonElement>('[data-act="syncJoin"]')?.click();
  } else if (e.key === 'Enter' && el instanceof HTMLInputElement && el.dataset.p && el.closest('.wz-body')) {
    // I veiviseren går Enter («Neste» på tastaturet) til neste felt, og fra siste felt videre til neste steg
    e.preventDefault();
    const fields = [...document.querySelectorAll<HTMLInputElement>('.wz-body input[data-p]')];
    const next = fields[fields.indexOf(el) + 1];
    if (next) next.focus();
    else {
      el.blur();
      document.querySelector<HTMLButtonElement>('[data-act="wzNext"]')?.click();
    }
  } else if (e.key === 'Enter' && el instanceof HTMLInputElement && el.dataset.p) {
    el.blur();
  }
});
window.addEventListener('hashchange', () => {
  if (ALIASES[location.hash.slice(1)]) return void (location.hash = ALIASES[location.hash.slice(1)]!);
  render();
  window.scrollTo(0, 0);
});
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
  applyTheme();
  render();
});

applyTheme();
render();
void sync.init();
initPwa(() => render());
void notify.initNotify(SYNC_URL, render);
