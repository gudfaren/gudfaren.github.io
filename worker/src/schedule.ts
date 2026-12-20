/**
 * Regner ut når en påminnelse skal sendes neste gang, i brukerens egen tidssone,
 * slik at «hver søndag kl. 18» også stemmer etter overgang til sommertid.
 */

export type Freq = 'once' | 'daily' | 'weekly' | 'monthly';

export interface Rule {
  freq: Freq;
  /** Klokkeslett «TT:MM» */
  time: string;
  /** Ukedag for ukentlig, 0 = søndag … 6 = lørdag */
  dow?: number;
  /** Dag i måneden for månedlig; høyere enn antall dager gir siste dag i måneden */
  dom?: number;
  /** Dato «ÅÅÅÅ-MM-DD» for én gang */
  date?: string;
}

const fmtCache = new Map<string, Intl.DateTimeFormat>();

function formatter(tz: string): Intl.DateTimeFormat {
  let f = fmtCache.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat('en-US', {
      timeZone: tz,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
    fmtCache.set(tz, f);
  }
  return f;
}

/** Gyldig IANA-tidssone, ellers Europe/Oslo. */
export function safeTz(tz: unknown): string {
  if (typeof tz === 'string' && tz.length < 64) {
    try {
      formatter(tz);
      return tz;
    } catch {
      /* ugyldig */
    }
  }
  return 'Europe/Oslo';
}

/** Lokal dato og tid i tidssonen for et tidspunkt. */
export function localParts(ts: number, tz: string): { y: number; m: number; d: number; h: number; mi: number } {
  const p: Record<string, number> = {};
  for (const part of formatter(tz).formatToParts(new Date(ts))) {
    if (part.type !== 'literal') p[part.type] = Number(part.value);
  }
  return { y: p.year!, m: p.month!, d: p.day!, h: p.hour! % 24, mi: p.minute! };
}

function offset(ts: number, tz: string): number {
  const p = localParts(ts, tz);
  return Date.UTC(p.y, p.m - 1, p.d, p.h, p.mi) - Math.floor(ts / 60000) * 60000;
}

/** Tidspunkt (ms) for en lokal dato og tid i tidssonen. */
export function zoned(y: number, m: number, d: number, h: number, mi: number, tz: string): number {
  const guess = Date.UTC(y, m - 1, d, h, mi);
  const o1 = offset(guess, tz);
  let t = guess - o1;
  const o2 = offset(t, tz);
  if (o2 !== o1) t = guess - o2;
  return t;
}

function parseTime(s: string): [number, number] {
  const m = /^(\d{1,2}):(\d{2})$/.exec(s);
  if (!m) return [18, 0];
  return [Math.min(23, Number(m[1])), Math.min(59, Number(m[2]))];
}

/** Neste gang regelen slår til etter «after», eller null hvis den ikke gjør det igjen. */
export function nextAfter(rule: Rule, tz: string, after: number): number | null {
  const [hh, mm] = parseTime(rule.time);
  if (rule.freq === 'once') {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(rule.date ?? '');
    if (!m) return null;
    const t = zoned(Number(m[1]), Number(m[2]), Number(m[3]), hh, mm, tz);
    return t > after ? t : null;
  }
  const start = localParts(after, tz);
  for (let i = 0; i < 400; i++) {
    const day = new Date(Date.UTC(start.y, start.m - 1, start.d + i));
    const y = day.getUTCFullYear();
    const mo = day.getUTCMonth() + 1;
    const d = day.getUTCDate();
    let hit = rule.freq === 'daily';
    if (rule.freq === 'weekly') hit = day.getUTCDay() === (rule.dow ?? 0);
    if (rule.freq === 'monthly') {
      const last = new Date(Date.UTC(y, mo, 0)).getUTCDate();
      hit = d === Math.min(Math.max(1, rule.dom ?? 1), last);
    }
    if (!hit) continue;
    const t = zoned(y, mo, d, hh, mm, tz);
    if (t > after) return t;
  }
  return null;
}
