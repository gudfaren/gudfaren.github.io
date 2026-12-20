/**
 * Synk-Worker for Min økonomi.
 *
 * Lagrer én kryptert blob per synkkode i D1. Serveren ser aldri selve koden eller
 * innholdet: id er SHA-256 av koden, og bloben er kryptert med AES-GCM i nettleseren.
 *
 *   GET    /v1/vault/:id   → { blob, updated } eller 404
 *   PUT    /v1/vault/:id   { blob, updated } → { updated }, eller 409 med nyere versjon
 *   DELETE /v1/vault/:id   → 204
 */

export interface Env {
  DB: D1Database;
  ALLOWED_ORIGINS?: string;
}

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
    'access-control-allow-methods': 'GET, PUT, DELETE, OPTIONS',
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

async function handle(req: Request, env: Env, cors: Record<string, string>): Promise<Response> {
  const url = new URL(req.url);
  if (url.pathname === '/' || url.pathname === '/health') return json({ ok: true }, 200, cors);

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
} satisfies ExportedHandler<Env>;
