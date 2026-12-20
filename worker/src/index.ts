/**
 * Synk-Worker for Min økonomi.
 *
 * Lagrer én kryptert blob per synkkode i D1. Serveren ser aldri selve koden eller
 * innholdet: id er SHA-256 av koden, og bloben er kryptert med AES-GCM i nettleseren.
 *
 *   GET    /v1/vault/:id   → { blob, updated } eller 404
 *   PUT    /v1/vault/:id   { blob, updated } → { updated }, eller 409 med nyere versjon
 *   DELETE /v1/vault/:id   → 204
 *   POST   /v1/categorize  { categories, items } → { results: { [key]: kategori } }
 *
 * Kategoriseringen bruker Cloudflare Workers AI. Den får bare butikknavn,
 * betalingstype og et typisk beløp, og ingenting av det lagres.
 *
 *   GET    /v1/push/key        → { key } (offentlig VAPID-nøkkel)
 *   PUT    /v1/push/:id        { sub, tz, reminders } → { next: { [påminnelse]: tidspunkt } }
 *   POST   /v1/push/:id/test   → sender et testvarsel
 *   DELETE /v1/push/:id        → slår av varsler for enheten
 *
 * Påminnelsene sendes av en cron-trigger hvert femte minutt (se push.ts).
 */

import { handlePush, runDue } from './push';

export interface Env {
  DB: D1Database;
  AI?: Ai;
  ALLOWED_ORIGINS?: string;
}

interface CategorizeItem {
  k: string;
  t: string;
  type?: string;
  amt?: number;
}

// Prøves i rekkefølge: modellkatalogen i Workers AI endrer seg, så en utgått modell skal ikke stoppe alt.
const AI_MODELS = [
  '@cf/meta/llama-3.3-70b-instruct-fp8-fast',
  '@cf/mistralai/mistral-small-3.1-24b-instruct',
  '@cf/meta/llama-3.1-8b-instruct-fast',
];
const MAX_ITEMS = 40;
const MAX_CATEGORIES = 30;

interface VaultRow {
  blob: string;
  updated: number;
}

const DEFAULT_ORIGINS = ['https://gudfaren.github.io', 'http://localhost:5173', 'http://localhost:4173'];
const ID_PATTERN = /^[a-f0-9]{64}$/;
const MAX_BLOB_BYTES = 2 * 1024 * 1024;
const ROUTE = /^\/v1\/vault\/([^/]+)$/;

function corsHeaders(req: Request, env: Env): Record<string, string> {
  const origin = req.headers.get('origin') ?? '';
  const configured = (env.ALLOWED_ORIGINS ?? '').split(',').map((s) => s.trim()).filter(Boolean);
  const allowed = configured.length ? configured : DEFAULT_ORIGINS;
  const allow = allowed.includes(origin) ? origin : allowed[0]!;
  return {
    'access-control-allow-origin': allow,
    'access-control-allow-methods': 'GET, PUT, POST, DELETE, OPTIONS',
    'access-control-allow-headers': 'content-type',
    'access-control-max-age': '86400',
    vary: 'origin',
  };
}

function json(body: unknown, status: number, cors: Record<string, string>): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...cors, 'content-type': 'application/json', 'cache-control': 'no-store' },
  });
}

async function read(env: Env, id: string): Promise<VaultRow | null> {
  return env.DB.prepare('SELECT blob, updated FROM vaults WHERE id = ?1').bind(id).first<VaultRow>();
}

const clean = (v: unknown, max: number): string => String(v ?? '').replace(/[\r\n]+/g, ' ').slice(0, max).trim();

async function categorize(req: Request, env: Env, cors: Record<string, string>): Promise<Response> {
  if (!env.AI) return json({ error: 'ai_unavailable' }, 503, cors);
  let body: { categories?: unknown; items?: unknown };
  try {
    body = await req.json();
  } catch {
    return json({ error: 'invalid_json' }, 400, cors);
  }
  const categories = Array.isArray(body.categories) ? body.categories.map((c) => clean(c, 40)).filter(Boolean).slice(0, MAX_CATEGORIES) : [];
  const items = (Array.isArray(body.items) ? body.items : []).slice(0, MAX_ITEMS).map(
    (it: CategorizeItem): CategorizeItem => ({ k: clean(it?.k, 80), t: clean(it?.t, 80), type: clean(it?.type, 40), amt: Number(it?.amt) || 0 }),
  );
  if (!categories.length || !items.length) return json({ error: 'invalid_body' }, 400, cors);

  const list = items.map((it, i) => `${i + 1}. ${it.t} | ${it.type} | ${Math.round(it.amt ?? 0)} kr`).join('\n');
  const messages = [
    {
      role: 'system',
      content:
        'Du kategoriserer norske banktransaksjoner. Svar kun med JSON: et objekt der nøkkelen er nummeret på transaksjonen og verdien er nøyaktig én av kategoriene. ' +
        'Bruk navnet på butikken/firmaet og hva slags virksomhet det er (f.eks. hotell = reise/fritid, frisør = personlig pleie, blomster = gaver/fritid). ' +
        'Velg "Ukjent" heller enn å gjette: hvis ingen kategori passer godt, eller du ikke vet hva firmaet driver med, skal svaret være "Ukjent". ' +
        'Negative beløp er utgifter, positive er inntekter.',
    },
    { role: 'user', content: `Kategorier: ${categories.join(', ')}, Ukjent\n\nTransaksjoner (butikk | betalingstype | beløp):\n${list}\n\nSvar med JSON, f.eks. {"1": "${categories[0]}", "2": "Ukjent"}` },
  ];

  let text = '';
  let model = '';
  const errors: string[] = [];
  for (const m of AI_MODELS) {
    try {
      const out = (await env.AI.run(m as keyof AiModels, { messages, max_tokens: 1200, temperature: 0 } as never)) as { response?: unknown };
      text = typeof out.response === 'string' ? out.response : JSON.stringify(out.response ?? '');
      model = m;
      break;
    } catch (e) {
      const msg = String(e).slice(0, 200);
      if (/limit|quota|neuron/i.test(msg)) return json({ error: 'quota', detail: msg }, 429, cors);
      errors.push(`${m}: ${msg}`);
    }
  }
  if (!model) return json({ error: 'ai_error', detail: errors }, 502, cors);

  // Modellen svarer av og til med litt tekst rundt JSON-en, så den plukkes ut
  let parsed: Record<string, unknown> = {};
  const match = text.match(/\{[\s\S]*\}/);
  if (match) {
    try {
      parsed = JSON.parse(match[0]);
    } catch {
      for (const m of match[0].matchAll(/"?(\d+)"?\s*:\s*"([^"]+)"/g)) parsed[m[1]!] = m[2];
    }
  }
  const results: Record<string, string> = {};
  items.forEach((it, i) => {
    const v = String(parsed[String(i + 1)] ?? '').trim();
    const hit = categories.find((c) => c.toLowerCase() === v.toLowerCase());
    if (hit) results[it.k] = hit;
  });
  return json({ results, model }, 200, cors);
}

async function handle(req: Request, env: Env, cors: Record<string, string>): Promise<Response> {
  const url = new URL(req.url);
  if (url.pathname === '/' || url.pathname === '/health') return json({ ok: true, ai: !!env.AI }, 200, cors);
  if (url.pathname === '/v1/categorize') {
    return req.method === 'POST' ? categorize(req, env, cors) : json({ error: 'method_not_allowed' }, 405, cors);
  }

  if (url.pathname.startsWith('/v1/push/')) {
    const res = await handlePush(req, env, url.pathname, (body, status) => json(body, status, cors), ID_PATTERN);
    if (res) return res;
  }

  const match = ROUTE.exec(url.pathname);
  if (!match) return json({ error: 'not_found' }, 404, cors);
  const id = match[1]!;
  if (!ID_PATTERN.test(id)) return json({ error: 'invalid_id' }, 400, cors);

  if (req.method === 'GET') {
    const row = await read(env, id);
    return row ? json(row, 200, cors) : json({ error: 'not_found' }, 404, cors);
  }

  if (req.method === 'DELETE') {
    await env.DB.prepare('DELETE FROM vaults WHERE id = ?1').bind(id).run();
    return new Response(null, { status: 204, headers: cors });
  }

  if (req.method === 'PUT') {
    const length = Number(req.headers.get('content-length') ?? 0);
    if (length > MAX_BLOB_BYTES) return json({ error: 'too_large' }, 413, cors);

    let body: { blob?: unknown; updated?: unknown };
    try {
      body = await req.json();
    } catch {
      return json({ error: 'invalid_json' }, 400, cors);
    }
    const { blob, updated } = body;
    if (typeof blob !== 'string' || !blob || typeof updated !== 'number' || !Number.isFinite(updated)) {
      return json({ error: 'invalid_body' }, 400, cors);
    }
    if (blob.length > MAX_BLOB_BYTES) return json({ error: 'too_large' }, 413, cors);

    // Skriver bare hvis denne versjonen er nyere enn den som ligger lagret.
    const result = await env.DB.prepare(
      `INSERT INTO vaults (id, blob, updated, created) VALUES (?1, ?2, ?3, ?4)
       ON CONFLICT(id) DO UPDATE SET blob = excluded.blob, updated = excluded.updated
       WHERE excluded.updated > vaults.updated`,
    )
      .bind(id, blob, updated, Date.now())
      .run();

    if (result.meta.changes === 0) {
      const current = await read(env, id);
      return json(current ?? { error: 'conflict' }, 409, cors);
    }
    return json({ updated }, 200, cors);
  }

  return json({ error: 'method_not_allowed' }, 405, cors);
}

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const cors = corsHeaders(req, env);
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
    try {
      return await handle(req, env, cors);
    } catch (e) {
      console.error(e);
      return json({ error: 'server_error' }, 500, cors);
    }
  },
  /** Kjøres av cron-triggeren hvert femte minutt og sender forfalte påminnelser. */
  async scheduled(_event: ScheduledController, env: Env, ctx: ExecutionContext): Promise<void> {
    ctx.waitUntil(
      runDue(env).then(
        (r) => console.log('push', JSON.stringify(r)),
        (e) => console.error('push', e),
      ),
    );
  },
} satisfies ExportedHandler<Env>;
