/**
 * Push-varsler (Web Push) for Min økonomi.
 *
 * Hver enhet som slår på varsler, får en tilfeldig id og lagrer push-abonnementet
 * og påminnelsene sine her. En cron-jobb sjekker hvert femte minutt hvilke
 * påminnelser som er forfalt, og sender dem kryptert til nettleserens
 * push-tjeneste (Apple, Google, Mozilla, Microsoft).
 *
 * VAPID-nøkkelparet lages av Workeren selv første gang og ligger i D1,
 * så det finnes ingen hemmelighet i koden eller repoet.
 */
import { nextAfter, safeTz, type Rule } from './schedule';

export interface PushEnv {
  DB: D1Database;
}

interface Subscription {
  endpoint: string;
  keys: { p256dh: string; auth: string };
}

export interface Reminder extends Rule {
  id: string;
  title: string;
  body: string;
  url: string;
  on: boolean;
  next: number | null;
}

interface PushRow {
  id: string;
  sub: string;
  tz: string;
  rem: string;
}

const MAX_REMINDERS = 20;
/** Påminnelser som er mer enn så mye forsinket (f.eks. etter nedetid), hoppes over i stedet for å sendes i klump. */
const STALE_MS = 6 * 3600 * 1000;
/** Bare kjente push-tjenester godtas, så Workeren ikke kan brukes til å sende forespørsler til vilkårlige adresser. */
const PUSH_HOSTS = [/^fcm\.googleapis\.com$/, /^([a-z0-9-]+\.)*push\.apple\.com$/, /^([a-z0-9-]+\.)*push\.services\.mozilla\.com$/, /^([a-z0-9-]+\.)*notify\.windows\.com$/];

/* ---------- Hjelpere ---------- */

const enc = new TextEncoder();

export function b64u(buf: ArrayBuffer | Uint8Array): string {
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function unb64u(s: string): Uint8Array {
  const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}

function concat(...parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
}

async function hkdf(salt: Uint8Array, ikm: Uint8Array, info: Uint8Array, bytes: number): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, key, bytes * 8));
}

let tablesReady = false;

export async function ensureTables(env: PushEnv): Promise<void> {
  if (tablesReady) return;
  await env.DB.batch([
    env.DB.prepare('CREATE TABLE IF NOT EXISTS push_keys (k TEXT PRIMARY KEY, v TEXT NOT NULL)'),
    env.DB.prepare('CREATE TABLE IF NOT EXISTS push_subs (id TEXT PRIMARY KEY, sub TEXT NOT NULL, tz TEXT NOT NULL, rem TEXT NOT NULL, next INTEGER, updated INTEGER NOT NULL)'),
    env.DB.prepare('CREATE INDEX IF NOT EXISTS push_subs_next ON push_subs (next)'),
  ]);
  tablesReady = true;
}

/* ---------- VAPID ---------- */

interface Vapid {
  pub: string;
  key: CryptoKey;
}

let vapidCache: Vapid | null = null;

export async function vapid(env: PushEnv): Promise<Vapid> {
  if (vapidCache) return vapidCache;
  await ensureTables(env);
  let row = await env.DB.prepare("SELECT v FROM push_keys WHERE k = 'vapid'").first<{ v: string }>();
  if (!row) {
    const pair = (await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify'])) as CryptoKeyPair;
    const jwk = await crypto.subtle.exportKey('jwk', pair.privateKey);
    const pub = b64u((await crypto.subtle.exportKey('raw', pair.publicKey)) as ArrayBuffer);
    // INSERT OR IGNORE: hvis to forespørsler lager nøkler samtidig, vinner den første
    await env.DB.prepare("INSERT OR IGNORE INTO push_keys (k, v) VALUES ('vapid', ?1)").bind(JSON.stringify({ jwk, pub })).run();
    row = await env.DB.prepare("SELECT v FROM push_keys WHERE k = 'vapid'").first<{ v: string }>();
  }
  const { jwk, pub } = JSON.parse(row!.v) as { jwk: JsonWebKey; pub: string };
  const key = await crypto.subtle.importKey('jwk', jwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  vapidCache = { pub, key };
  return vapidCache;
}

export async function vapidJwt(v: Vapid, endpoint: string, now = Date.now()): Promise<string> {
  const header = b64u(enc.encode(JSON.stringify({ typ: 'JWT', alg: 'ES256' })));
  const claims = b64u(enc.encode(JSON.stringify({ aud: new URL(endpoint).origin, exp: Math.floor(now / 1000) + 12 * 3600, sub: 'https://gudfaren.github.io' })));
  const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, v.key, enc.encode(`${header}.${claims}`));
  return `${header}.${claims}.${b64u(sig)}`;
}

/* ---------- Kryptering (RFC 8291, aes128gcm) ---------- */

export async function encryptPayload(payload: Uint8Array, p256dh: string, auth: string): Promise<Uint8Array> {
  const uaPublic = unb64u(p256dh);
  const authSecret = unb64u(auth);
  const local = (await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits'])) as CryptoKeyPair;
  const asPublic = new Uint8Array((await crypto.subtle.exportKey('raw', local.publicKey)) as ArrayBuffer);
  const uaKey = await crypto.subtle.importKey('raw', uaPublic, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: uaKey } as never, local.privateKey, 256));

  const ikm = await hkdf(authSecret, shared, concat(enc.encode('WebPush: info\0'), uaPublic, asPublic), 32);
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const cek = await hkdf(salt, ikm, enc.encode('Content-Encoding: aes128gcm\0'), 16);
  const nonce = await hkdf(salt, ikm, enc.encode('Content-Encoding: nonce\0'), 12);

  const aes = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['encrypt']);
  // 0x02 markerer siste (og eneste) blokk
  const cipher = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, aes, concat(payload, new Uint8Array([2]))));

  const header = new Uint8Array(21 + asPublic.length);
  header.set(salt, 0);
  new DataView(header.buffer).setUint32(16, 4096);
  header[20] = asPublic.length;
  header.set(asPublic, 21);
  return concat(header, cipher);
}

/** Sender ett varsel. Returnerer HTTP-status fra push-tjenesten. */
export async function sendPush(env: PushEnv, sub: Subscription, message: { title: string; body: string; url: string; tag: string }): Promise<number> {
  const v = await vapid(env);
  const body = await encryptPayload(enc.encode(JSON.stringify(message)), sub.keys.p256dh, sub.keys.auth);
  const res = await fetch(sub.endpoint, {
    method: 'POST',
    headers: {
      authorization: `vapid t=${await vapidJwt(v, sub.endpoint)}, k=${v.pub}`,
      'content-encoding': 'aes128gcm',
      'content-type': 'application/octet-stream',
      ttl: '86400',
      urgency: 'normal',
    },
    body,
  });
  return res.status;
}

/* ---------- Validering ---------- */

const str = (v: unknown, max: number): string => String(v ?? '').replace(/[\r\n]+/g, ' ').slice(0, max).trim();

function parseSub(v: unknown): Subscription | null {
  const s = v as Subscription;
  if (!s || typeof s.endpoint !== 'string' || !s.keys || typeof s.keys.p256dh !== 'string' || typeof s.keys.auth !== 'string') return null;
  let url: URL;
  try {
    url = new URL(s.endpoint);
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' || !PUSH_HOSTS.some((re) => re.test(url.hostname))) return null;
  if (unb64u(s.keys.p256dh).length !== 65 || unb64u(s.keys.auth).length < 16) return null;
  return { endpoint: s.endpoint, keys: { p256dh: s.keys.p256dh, auth: s.keys.auth } };
}

function parseReminders(v: unknown, tz: string, now: number): Reminder[] {
  if (!Array.isArray(v)) return [];
  return v.slice(0, MAX_REMINDERS).map((r: Partial<Reminder>, i): Reminder => {
    const freq = (['once', 'daily', 'weekly', 'monthly'] as const).includes(r.freq as never) ? r.freq! : 'weekly';
    const url = typeof r.url === 'string' && /^\/[\w\-/#?=&.]*$/.test(r.url) ? r.url.slice(0, 100) : '/';
    const rem: Reminder = {
      id: str(r.id, 40) || `r${i}`,
      title: str(r.title, 80) || 'Påminnelse',
      body: str(r.body, 200),
      url,
      freq,
      time: /^\d{1,2}:\d{2}$/.test(String(r.time)) ? String(r.time) : '18:00',
      dow: Math.min(6, Math.max(0, Math.floor(Number(r.dow) || 0))),
      dom: Math.min(31, Math.max(1, Math.floor(Number(r.dom) || 1))),
      date: /^\d{4}-\d{2}-\d{2}$/.test(String(r.date)) ? String(r.date) : undefined,
      on: r.on !== false,
      next: null,
    };
    rem.next = rem.on ? nextAfter(rem, tz, now) : null;
    return rem;
  });
}

const earliest = (rems: Reminder[]): number | null => {
  const ts = rems.map((r) => r.next).filter((n): n is number => typeof n === 'number');
  return ts.length ? Math.min(...ts) : null;
};

const nextMap = (rems: Reminder[]): Record<string, number | null> => Object.fromEntries(rems.map((r) => [r.id, r.next]));

/* ---------- HTTP ---------- */

type Json = (body: unknown, status: number) => Response;

/** Håndterer /v1/push/… og returnerer null hvis stien ikke hører hit. */
export async function handlePush(req: Request, env: PushEnv, path: string, json: Json, idPattern: RegExp): Promise<Response | null> {
  if (path === '/v1/push/key') {
    const v = await vapid(env);
    return json({ key: v.pub }, 200);
  }
  const m = /^\/v1\/push\/([^/]+)(\/test)?$/.exec(path);
  if (!m) return null;
  const id = m[1]!;
  if (!idPattern.test(id)) return json({ error: 'invalid_id' }, 400);
  await ensureTables(env);

  if (m[2]) {
    if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);
    const row = await env.DB.prepare('SELECT sub FROM push_subs WHERE id = ?1').bind(id).first<{ sub: string }>();
    if (!row) return json({ error: 'not_found' }, 404);
    const status = await sendPush(env, JSON.parse(row.sub), {
      title: 'Varsler er på',
      body: 'Slik ser påminnelsene fra Min økonomi ut.',
      url: '/#data',
      tag: 'test',
    });
    if (status === 404 || status === 410) {
      await env.DB.prepare('DELETE FROM push_subs WHERE id = ?1').bind(id).run();
      return json({ error: 'expired', status }, 410);
    }
    return json({ ok: status >= 200 && status < 300, status }, status >= 200 && status < 300 ? 200 : 502);
  }

  if (req.method === 'DELETE') {
    await env.DB.prepare('DELETE FROM push_subs WHERE id = ?1').bind(id).run();
    return json({ ok: true }, 200);
  }

  if (req.method === 'PUT') {
    let body: { sub?: unknown; tz?: unknown; reminders?: unknown };
    try {
      body = await req.json();
    } catch {
      return json({ error: 'invalid_json' }, 400);
    }
    const sub = parseSub(body.sub);
    if (!sub) return json({ error: 'invalid_subscription' }, 400);
    const tz = safeTz(body.tz);
    const rems = parseReminders(body.reminders, tz, Date.now());
    await env.DB.prepare(
      `INSERT INTO push_subs (id, sub, tz, rem, next, updated) VALUES (?1, ?2, ?3, ?4, ?5, ?6)
       ON CONFLICT(id) DO UPDATE SET sub = excluded.sub, tz = excluded.tz, rem = excluded.rem, next = excluded.next, updated = excluded.updated`,
    )
      .bind(id, JSON.stringify(sub), tz, JSON.stringify(rems), earliest(rems), Date.now())
      .run();
    return json({ next: nextMap(rems) }, 200);
  }

  return json({ error: 'method_not_allowed' }, 405);
}

/* ---------- Cron ---------- */

/** Sender alle forfalte påminnelser og planlegger neste gang. */
export async function runDue(env: PushEnv, now = Date.now()): Promise<{ sent: number; failed: number; removed: number }> {
  await ensureTables(env);
  const { results } = await env.DB.prepare('SELECT id, sub, tz, rem FROM push_subs WHERE next IS NOT NULL AND next <= ?1 LIMIT 100').bind(now + 30_000).all<PushRow>();
  let sent = 0;
  let failed = 0;
  let removed = 0;
  for (const row of results) {
    const sub = JSON.parse(row.sub) as Subscription;
    const rems = JSON.parse(row.rem) as Reminder[];
    let gone = false;
    for (const r of rems) {
      if (!r.on || r.next === null || r.next > now + 30_000) continue;
      if (!gone && r.next > now - STALE_MS) {
        try {
          const status = await sendPush(env, sub, { title: r.title, body: r.body, url: r.url, tag: r.id });
          if (status === 404 || status === 410) gone = true;
          else if (status >= 200 && status < 300) sent++;
          else failed++;
        } catch (e) {
          console.error('push', e);
          failed++;
        }
      }
      r.next = nextAfter(r, row.tz, Math.max(now, r.next) + 60_000);
      if (r.next === null && r.freq === 'once') r.on = false;
    }
    if (gone) {
      await env.DB.prepare('DELETE FROM push_subs WHERE id = ?1').bind(row.id).run();
      removed++;
    } else {
      await env.DB.prepare('UPDATE push_subs SET rem = ?2, next = ?3 WHERE id = ?1').bind(row.id, JSON.stringify(rems), earliest(rems)).run();
    }
  }
  return { sent, failed, removed };
}
