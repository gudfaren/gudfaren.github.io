/**
 * Synkronisering mellom enheter via en Cloudflare Worker med D1.
 *
 * Synkkoden er både nøkkel og passord:
 *  - Serveren får bare SHA-256 av koden som id, aldri selve koden.
 *  - Dataene krypteres i nettleseren med AES-GCM og en nøkkel avledet fra koden (PBKDF2),
 *    så det som lagres i databasen kan ikke leses av noen uten koden.
 */
import type { State } from './types';

export const SYNC_URL: string = (import.meta.env.VITE_SYNC_URL as string | undefined) ?? 'https://minokonomi-sync.hvxgw7wrmy.workers.dev';

const STORE_KEY = 'oko-sync';
const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ'; // Crockford base32, uten I, L, O og U
const CODE_LENGTH = 16;
const PBKDF2_ITERATIONS = 200_000;

export type SyncPhase = 'off' | 'idle' | 'syncing' | 'ok' | 'error' | 'offline';

export interface SyncStatus {
  phase: SyncPhase;
  code: string | null;
  last: number;
  message: string;
}

interface Remote {
  blob: string;
  updated: number;
}

interface Keys {
  id: string;
  key: CryptoKey;
}

const enc = new TextEncoder();
const dec = new TextDecoder();

export function generateCode(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(CODE_LENGTH));
  const raw = Array.from(bytes, (b) => ALPHABET[b % 32]).join('');
  return formatCode(raw);
}

/** Godtar små bokstaver, mellomrom og bindestreker, og retter O→0 og I/L→1. */
export function normalizeCode(input: string): string | null {
  const raw = input.toUpperCase().replace(/[^0-9A-Z]/g, '').replace(/O/g, '0').replace(/[IL]/g, '1');
  if (raw.length !== CODE_LENGTH || [...raw].some((c) => !ALPHABET.includes(c))) return null;
  return formatCode(raw);
}

function formatCode(raw: string): string {
  return raw.match(/.{1,4}/g)!.join('-');
}

function toHex(buf: ArrayBuffer): string {
  return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, '0')).join('');
}

function toB64(bytes: Uint8Array): string {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

function fromB64(b64: string): Uint8Array<ArrayBuffer> {
  const bin = atob(b64);
  const out = new Uint8Array(new ArrayBuffer(bin.length));
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function deriveKeys(code: string): Promise<Keys> {
  const plain = code.replace(/-/g, '');
  const id = toHex(await crypto.subtle.digest('SHA-256', enc.encode(`minokonomi:id:${plain}`)));
  const material = await crypto.subtle.importKey('raw', enc.encode(plain), 'PBKDF2', false, ['deriveKey']);
  const key = await crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt: enc.encode('minokonomi:v1'), iterations: PBKDF2_ITERATIONS, hash: 'SHA-256' },
    material,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
  return { id, key };
}

async function encrypt(key: CryptoKey, state: State): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, enc.encode(JSON.stringify(state))));
  const out = new Uint8Array(iv.length + ct.length);
  out.set(iv);
  out.set(ct, iv.length);
  return toB64(out);
}

async function decrypt(key: CryptoKey, blob: string): Promise<unknown> {
  const bytes = fromB64(blob);
  const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: bytes.subarray(0, 12) }, key, bytes.subarray(12));
  return JSON.parse(dec.decode(plain));
}

class HttpError extends Error {
  constructor(public status: number, public body: unknown) {
    super(`HTTP ${status}`);
  }
}

async function api(method: string, id: string, body?: unknown): Promise<Remote | null> {
  const res = await fetch(`${SYNC_URL}/v1/vault/${id}`, {
    method,
    headers: body ? { 'content-type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  if (res.status === 404) return null;
  const data = res.headers.get('content-type')?.includes('json') ? await res.json() : null;
  if (!res.ok) throw new HttpError(res.status, data);
  return data as Remote | null;
}

export interface SyncCallbacks {
  /** Henter gjeldende lokale tilstand. */
  getState: () => State;
  /** Erstatter lokal tilstand med data fra en annen enhet. */
  applyRemote: (data: unknown) => void;
  /** Kalles når status endres, slik at grensesnittet kan oppdateres. */
  onStatus: (status: SyncStatus) => void;
}

export class SyncEngine {
  private keys: Keys | null = null;
  private status: SyncStatus = { phase: 'off', code: null, last: 0, message: '' };
  private pushTimer: ReturnType<typeof setTimeout> | undefined;
  private busy = false;
  private queued = false;
  /** Tidsstempel for siste versjon vi vet ligger på serveren. */
  private remoteUpdated = 0;

  constructor(private cb: SyncCallbacks) {
    window.addEventListener('online', () => void this.sync());
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') void this.sync();
    });
  }

  get current(): SyncStatus {
    return this.status;
  }

  private set(patch: Partial<SyncStatus>): void {
    this.status = { ...this.status, ...patch };
    this.cb.onStatus(this.status);
  }

  /** Viser en melding i synkkortet. */
  note(message: string): void {
    this.set({ message });
  }

  /** Starter synk med lagret kode, hvis den finnes. */
  async init(): Promise<void> {
    let code: string | null = null;
    try {
      code = JSON.parse(localStorage.getItem(STORE_KEY) || 'null')?.code ?? null;
    } catch {
      /* ingen lagret kode */
    }
    if (!code) return;
    this.keys = await deriveKeys(code);
    this.set({ phase: 'idle', code });
    await this.sync();
  }

  /** Lager ny kode og laster opp dataene på denne enheten. */
  async create(): Promise<string> {
    const code = generateCode();
    await this.connect(code, 'push');
    return code;
  }

  /** Kobler til en eksisterende kode. Data fra serveren erstatter dataene her. */
  async join(input: string): Promise<void> {
    const code = normalizeCode(input);
    if (!code) throw new Error('Koden må ha 16 tegn, for eksempel ABCD-EFGH-JKMN-PQRS.');
    await this.connect(code, 'pull');
  }

  private async connect(code: string, mode: 'push' | 'pull'): Promise<void> {
    this.set({ phase: 'syncing', message: '' });
    const keys = await deriveKeys(code);
    if (mode === 'pull') {
      let remote: Remote | null;
      try {
        remote = await api('GET', keys.id);
      } catch {
        this.set({ phase: this.keys ? 'ok' : 'off' });
        throw new Error('Fikk ikke kontakt med synktjenesten. Sjekk nettforbindelsen og prøv igjen.');
      }
      if (!remote) {
        this.set({ phase: this.keys ? 'ok' : 'off' });
        throw new Error('Fant ingen data for denne koden. Sjekk at den er skrevet riktig.');
      }
      this.cb.applyRemote(await decrypt(keys.key, remote.blob));
      this.remoteUpdated = remote.updated;
    }
    this.keys = keys;
    localStorage.setItem(STORE_KEY, JSON.stringify({ code }));
    this.set({ code });
    if (mode === 'push') await this.push();
    else this.set({ phase: 'ok', last: Date.now() });
  }

  /** Slår av synk på denne enheten. Dataene på serveren beholdes. */
  disable(): void {
    localStorage.removeItem(STORE_KEY);
    this.keys = null;
    this.remoteUpdated = 0;
    clearTimeout(this.pushTimer);
    this.set({ phase: 'off', code: null, last: 0, message: '' });
  }

  /** Sletter dataene på serveren og slår av synk. */
  async destroy(): Promise<void> {
    if (this.keys) await api('DELETE', this.keys.id);
    this.disable();
  }

  /** Planlegger opplasting kort tid etter siste endring. */
  schedulePush(): void {
    if (!this.keys) return;
    clearTimeout(this.pushTimer);
    this.pushTimer = setTimeout(() => void this.push(), 1200);
  }

  /** Henter nyere data fra serveren, eller laster opp hvis denne enheten er nyest. */
  async sync(): Promise<void> {
    if (!this.keys) return;
    await this.run(async (keys) => {
      const remote = await api('GET', keys.id);
      const local = this.cb.getState();
      if (remote && remote.updated > local.ts) {
        this.cb.applyRemote(await decrypt(keys.key, remote.blob));
        this.remoteUpdated = remote.updated;
      } else if (!remote || local.ts > remote.updated) {
        await this.upload(keys);
      } else {
        this.remoteUpdated = remote.updated;
      }
    });
  }

  private async push(): Promise<void> {
    if (!this.keys) return;
    await this.run((keys) => this.upload(keys));
  }

  private async upload(keys: Keys): Promise<void> {
    const state = this.cb.getState();
    if (state.ts <= this.remoteUpdated) return;
    try {
      const res = await api('PUT', keys.id, { blob: await encrypt(keys.key, state), updated: state.ts });
      this.remoteUpdated = res?.updated ?? state.ts;
    } catch (e) {
      // 409: en annen enhet har lagret noe nyere. Den versjonen vinner.
      if (e instanceof HttpError && e.status === 409 && e.body && typeof e.body === 'object') {
        const remote = e.body as Remote;
        this.cb.applyRemote(await decrypt(keys.key, remote.blob));
        this.remoteUpdated = remote.updated;
        return;
      }
      throw e;
    }
  }

  /** Kjører én synkoperasjon av gangen og håndterer feil og frakoblet nett. */
  private async run(task: (keys: Keys) => Promise<void>): Promise<void> {
    if (this.busy) {
      this.queued = true;
      return;
    }
    const keys = this.keys;
    if (!keys) return;
    this.busy = true;
    this.set({ phase: 'syncing' });
    try {
      await task(keys);
      this.set({ phase: 'ok', last: Date.now(), message: '' });
    } catch (e) {
      const offline = !navigator.onLine || e instanceof TypeError;
      this.set({
        phase: offline ? 'offline' : 'error',
        message: offline ? 'Ingen nettforbindelse. Endringene synkes når du er på nett igjen.' : 'Synk feilet. Prøver igjen ved neste endring.',
      });
    } finally {
      this.busy = false;
      if (this.queued) {
        this.queued = false;
        void this.push();
      }
    }
  }
}
