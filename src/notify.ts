/**
 * Push-varsler: påminnelse om å hente tall fra nettbanken, og egne påminnelser.
 *
 * Varsler gjelder én enhet om gangen (hver telefon/PC har sitt eget push-abonnement),
 * så innstillingene lagres lokalt og synkes ikke mellom enheter.
 * Selve utsendingen gjøres av Workeren, slik at varslene kommer selv om appen er lukket.
 */
import { getPath, setPath } from './state';

export type Freq = 'once' | 'daily' | 'weekly' | 'monthly';

export interface Reminder {
  id: string;
  title: string;
  body: string;
  url: string;
  freq: Freq;
  time: string;
  dow: number;
  dom: number;
  date: string;
  on: boolean;
}

export interface NotifyState {
  /** Tilfeldig id for denne enheten hos Workeren */
  id: string | null;
  on: boolean;
  bank: Reminder;
  custom: Reminder[];
  /** Neste utsending per påminnelse, slik Workeren regnet det ut */
  next: Record<string, number | null>;
}

export type Support = 'ok' | 'ios-install' | 'unsupported';

const KEY = 'oko-varsler';
const MAX_CUSTOM = 15;

function tomorrow(): string {
  const d = new Date(Date.now() + 864e5);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function bankDefault(): Reminder {
  return {
    id: 'bank',
    title: 'Hent tall fra nettbanken',
    body: 'Last ned transaksjonene som CSV fra Nordea og importer dem under Forbruk.',
    url: '/#forbruk',
    freq: 'weekly',
    time: '18:00',
    dow: 0,
    dom: 1,
    date: tomorrow(),
    on: true,
  };
}

function load(): NotifyState {
  const base: NotifyState = { id: null, on: false, bank: bankDefault(), custom: [], next: {} };
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? 'null');
    if (raw && typeof raw === 'object') {
      return {
        ...base,
        ...raw,
        bank: { ...base.bank, ...raw.bank, id: 'bank' },
        custom: Array.isArray(raw.custom) ? raw.custom.slice(0, MAX_CUSTOM) : [],
        next: raw.next && typeof raw.next === 'object' ? raw.next : {},
      };
    }
  } catch {
    /* ødelagt eller ingen lagring */
  }
  return base;
}

export const N: NotifyState = load();
export let notifyMsg = '';
let busy = false;

function save(): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(N));
  } catch {
    /* lagring utilgjengelig */
  }
}

const standalone = (): boolean =>
  matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
const isIos = (): boolean => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1 && !('PushManager' in window));

export function support(): Support {
  const ok = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
  if (ok) return 'ok';
  // På iPhone og iPad finnes push bare i appen på Hjem-skjermen (iOS 16.4 eller nyere)
  if (isIos() && !standalone()) return 'ios-install';
  return 'unsupported';
}

export const permission = (): NotificationPermission | 'n/a' => ('Notification' in window ? Notification.permission : 'n/a');

function b64uToBytes(s: string): Uint8Array {
  const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}

function randomId(): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(32)), (b) => b.toString(16).padStart(2, '0')).join('');
}

async function registration(): Promise<ServiceWorkerRegistration> {
  const reg = await Promise.race([
    navigator.serviceWorker.ready,
    new Promise<never>((_, reject) => setTimeout(() => reject(new Error('Appen er ikke ferdig installert i nettleseren ennå. Last siden på nytt og prøv igjen.')), 8000)),
  ]);
  return reg;
}

async function subscription(base: string, create: boolean): Promise<PushSubscription | null> {
  const reg = await registration();
  const existing = await reg.pushManager.getSubscription();
  if (existing || !create) return existing;
  const { key } = (await fetch(`${base}/v1/push/key`).then((r) => {
    if (!r.ok) throw new Error('Fikk ikke kontakt med varseltjenesten.');
    return r.json();
  })) as { key: string };
  return reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64uToBytes(key) as BufferSource });
}

const reminders = (): Reminder[] => [N.bank, ...N.custom];

async function upload(base: string, sub: PushSubscription): Promise<void> {
  if (!N.id) N.id = randomId();
  const res = await fetch(`${base}/v1/push/${N.id}`, {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ sub: sub.toJSON(), tz: Intl.DateTimeFormat().resolvedOptions().timeZone, reminders: reminders() }),
  });
  if (!res.ok) throw new Error('Varseltjenesten avviste innstillingene.');
  N.next = ((await res.json()) as { next: Record<string, number | null> }).next ?? {};
  save();
}

/** Slår på varsler: ber om tillatelse, lager push-abonnement og sender påminnelsene til Workeren. */
export async function enable(base: string): Promise<void> {
  if (busy) return;
  busy = true;
  try {
    const p = await Notification.requestPermission();
    if (p !== 'granted') {
      notifyMsg =
        p === 'denied'
          ? 'Varsler er blokkert for denne siden. Tillat varsler i innstillingene til nettleseren eller telefonen, og prøv igjen.'
          : 'Du må tillate varsler for at påminnelsene skal komme.';
      return;
    }
    const sub = await subscription(base, true);
    if (!sub) throw new Error('Kunne ikke lage push-abonnement.');
    await upload(base, sub);
    N.on = true;
    save();
    notifyMsg = 'Varsler er på. Trykk «Send testvarsel» for å se hvordan de ser ut.';
  } catch (e) {
    notifyMsg = e instanceof Error ? e.message : 'Kunne ikke slå på varsler.';
  } finally {
    busy = false;
  }
}

export async function disable(base: string): Promise<void> {
  try {
    // Serveren får beskjed først, så varslene stopper selv om resten feiler
    if (N.id) await fetch(`${base}/v1/push/${N.id}`, { method: 'DELETE' }).catch(() => undefined);
    // Venter ikke på at service workeren blir klar; finnes den ikke, finnes heller ikke noe abonnement
    const reg = await navigator.serviceWorker?.getRegistration().catch(() => undefined);
    const sub = await reg?.pushManager?.getSubscription().catch(() => null);
    await sub?.unsubscribe().catch(() => false);
  } finally {
    N.on = false;
    N.id = null;
    N.next = {};
    save();
    notifyMsg = 'Varsler er slått av på denne enheten.';
  }
}

export async function sendTest(base: string): Promise<void> {
  if (!N.id) return;
  const res = await fetch(`${base}/v1/push/${N.id}/test`, { method: 'POST' }).catch(() => null);
  if (res?.ok) notifyMsg = 'Testvarselet er sendt. Det kan ta noen sekunder før det dukker opp.';
  else if (res?.status === 410 || res?.status === 404) {
    notifyMsg = 'Abonnementet har gått ut. Slå varsler av og på igjen.';
  } else notifyMsg = 'Kunne ikke sende testvarsel. Sjekk at du er på nett.';
}

let pushTimer: ReturnType<typeof setTimeout> | undefined;

/** Sender endrede påminnelser til Workeren litt etter siste endring. */
export function schedulePush(base: string, onDone: () => void): void {
  save();
  if (!N.on) return;
  clearTimeout(pushTimer);
  pushTimer = setTimeout(async () => {
    try {
      const sub = await subscription(base, true);
      if (sub) await upload(base, sub);
      notifyMsg = '';
    } catch {
      notifyMsg = 'Endringen er lagret her, men kom ikke fram til varseltjenesten. Den sendes neste gang du åpner appen på nett.';
    }
    onDone();
  }, 700);
}

/** Ved oppstart: friskt abonnement og ny tidsplan, f.eks. etter bytte av tidssone eller ny nettleserversjon. */
export async function initNotify(base: string, onDone: () => void): Promise<void> {
  if (!N.on || support() !== 'ok') return;
  if (permission() !== 'granted') {
    // Tillatelsen er trukket tilbake: serveren må også slutte å sende
    await disable(base);
    notifyMsg = 'Varsler er slått av fordi tillatelsen ble trukket tilbake.';
    return onDone();
  }
  try {
    const sub = await subscription(base, true);
    if (sub) await upload(base, sub);
  } catch {
    /* prøver igjen neste gang */
  }
  onDone();
}

/* ---------- Redigering ---------- */

export function addCustom(): void {
  if (N.custom.length >= MAX_CUSTOM) return;
  N.custom.push({
    id: 'c' + Date.now().toString(36),
    title: 'Ny påminnelse',
    body: '',
    url: '/',
    freq: 'weekly',
    time: '09:00',
    dow: 1,
    dom: 1,
    date: tomorrow(),
    on: true,
  });
}

export function removeCustom(i: number): void {
  const [gone] = N.custom.splice(i, 1);
  if (gone) delete N.next[gone.id];
}

/** Oppdaterer en verdi fra et felt med data-np="sti". */
export function setFromInput(el: HTMLInputElement | HTMLSelectElement): void {
  const path = el.dataset.np!;
  const current = getPath(N, path);
  let value: unknown = el.value;
  if (el instanceof HTMLInputElement && el.type === 'checkbox') value = el.checked;
  else if (typeof current === 'number') value = Number(el.value);
  setPath(N, path, value);
}

export const isBusy = (): boolean => busy;

/** Tilbakestiller innstillingene i minnet etter at alle data er slettet. */
export function resetNotify(): void {
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* ignorert */
  }
  Object.assign(N, load());
  notifyMsg = '';
}
