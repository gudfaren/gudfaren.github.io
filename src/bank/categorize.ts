import type { BankTx, State } from '../types';

/** Kategorier som ikke er budsjettposter. */
export const INCOME = 'Inntekt';
export const TRANSFER = 'Overføring';
export const IGNORE = 'Ignorer';
export const UNKNOWN = 'Ukjent';
export const SPECIAL = [INCOME, TRANSFER, IGNORE] as const;

/** Verdi i ai-tabellen når AI ikke fant noe svar, så vi ikke spør på nytt. */
const AI_NO_ANSWER = '?';

export type Source = 'rule' | 'auto' | 'ai' | 'none';

export interface Categorized {
  tx: BankTx;
  key: string;
  cat: string;
  source: Source;
}

/** Overføringer til og fra personer. Disse sendes aldri til AI. */
export const isPersonTransfer = (tx: BankTx): boolean => /^straks|^overføring$/i.test(tx.type);

/**
 * Lager en nøkkel per mottaker, slik at én kategori kan gjelde alle kjøp hos samme sted.
 * «7080001061890 MENY HOLMES» og «Vipps*MENY HOLMES» blir begge «MENY HOLMES».
 */
export function merchantKey(tx: BankTx): string {
  const raw = tx.title.toUpperCase().trim();
  if (isPersonTransfer(tx)) return `P:${raw}`;
  if (/^\d[\d. ]+$/.test(raw)) return `KONTO:${raw.replace(/\D/g, '')}`;
  const cleaned = raw
    .replace(/^(VIPPS[*#]|PAYPAL_?\*|ZETTLE_?\*|AER\*|SP |PL |AVARDA\*)/, '')
    .replace(/\*.*$/, '')
    .replace(/[0-9]+/g, ' ')
    .replace(/[^A-ZÆØÅ&. ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned.split(' ').slice(0, 3).join(' ') || raw;
}

/** Faste regler for kjente kjeder og betalingstyper. Første treff vinner. */
const RULES: [RegExp, string[]][] = [
  [/NORDNET|\bIKZ\b|ASK KONTO|^FOND\b|AKSJESPAREKONTO|KRON\b|FIRI|COINBASE/, ['Langsiktig investering', 'Investering', 'Sparing']],
  [/LEIEKOSTNAD|HUSLEIE|DEPOSITUM|RENTOLA|BOLIGLÅN|FELLESKOST/, ['Bolig', 'Husleie']],
  [/\b(REMA|KIWI|MENY|EXTRA|COOP|BUNNPRIS|SPAR|EUROSPAR|JOKER|HANA MAT|GROCERY LAB|ODA|ZABKA|LIDL|ICA)\b/, ['Mat og dagligvarer', 'Mat', 'Dagligvarer']],
  [/RUTER|ENTUR|\bVY\b|VY BUSS|ATB APP|SKYSS|KOLUMBUS|NOR-WAY|BOLT|UBER|EASYPARK|APCOA|CIRCLE K|\bST1\b|UNO-X|ESSO|SHELL|FLYTOGET|NORWEGIAN AIR|WIDERØE|\bSAS\b|AUTOPASS/, ['Transport']],
  [/APPLE\.COM|ANTHROPIC|SPOTIFY|NETFLIX|HBO|VIAPLAY|DISNEY|YOUTUBE|WHOOP|TRADINGVIEW|FAMILY NETT|TELENOR|TELIA|\bICE\b|TALKMORE|CHILLMOBIL|GOOGLE|MICROSOFT|ADOBE|JARLSBERG AVIS|AFTENPOSTEN/, ['Telefon og abonnementer', 'Abonnementer']],
  [/APOTEK|FARMASIET|MED24|APOTERA|HUDKLINIKK|BLODSJEKK|LEGE|TANNLEGE|FYSIO|\bSATS\b|\bEVO\b|FRISK|TRIMMEREN/, ['Trening og helse', 'Helse', 'Trening']],
  [/ONH|SEMESTERAVGIFT|UNIVERSITET|\bUIA\b|NTNU|BOKHANDEL|AKADEMIKA|STUDENT/, ['Studier', 'Utdanning']],
  [/\bMCD|BURGER KING|SUSHI|PEPPES|PIZZA|MAX BURGERS|\bKFC\b|CAFE|KAFFE|COFFEE|\bBAR\b|BARKADEN|PUB|TICKETCO|TICKETMASTER|KINO|NORSK TIPPING|SAMFUNDET|FASTFOOD|GRILL|KANTINE|ESPOS/, ['Fritid og sosialt', 'Fritid', 'Uteliv']],
  [/HM\.COM|H&M|ZALANDO|DRESSMANN|CUBUS|XXL|INTERSPORT|JYSK|IKEA|CLAS OHLSON|ELKJØP|POWER|KOMPLETT|COMPUTERSALG/, ['Klær og utstyr', 'Klær', 'Utstyr']],
];

function pick(s: State, names: string[]): string | null {
  const cats = s.budget.cats.map((c) => c.n);
  for (const n of names) {
    const hit = cats.find((c) => c.toLowerCase() === n.toLowerCase());
    if (hit) return hit;
  }
  return null;
}

/** Automatisk kategori ut fra betalingstype og kjente navn. */
export function autoCategory(s: State, tx: BankTx): string | null {
  const t = tx.type.toLowerCase();
  const title = tx.title.toUpperCase();
  if (t.includes('kontoregulering')) return TRANSFER;
  if (t === 'lønn') return INCOME;
  if (/KREDITTKORT|BANK NORWEGIAN|REVOLUT|NORGESGRUPPEN TRUMF/.test(title)) return TRANSFER;
  if (tx.amt > 0 && (t.startsWith('overførsel') || t.includes('kontantinnskudd'))) return INCOME;
  if (isPersonTransfer(tx)) return null;
  for (const [re, names] of RULES) if (re.test(title)) return pick(s, names);
  return null;
}

/** Betalingstyper som alltid betyr det samme, uansett mottaker. */
function fixedCategory(tx: BankTx): string | null {
  const t = tx.type.toLowerCase();
  if (t.includes('kontoregulering')) return TRANSFER;
  if (t === 'lønn') return INCOME;
  return null;
}

export function categorize(s: State, tx: BankTx): Categorized {
  const key = merchantKey(tx);
  const fixed = fixedCategory(tx);
  if (fixed) return { tx, key, cat: fixed, source: 'auto' };
  const rule = s.bank.rules[key];
  if (rule) return { tx, key, cat: rule, source: 'rule' };
  const auto = autoCategory(s, tx);
  if (auto) return { tx, key, cat: auto, source: 'auto' };
  const ai = s.bank.ai[key];
  if (ai && ai !== AI_NO_ANSWER) return { tx, key, cat: ai, source: 'ai' };
  return { tx, key, cat: UNKNOWN, source: 'none' };
}

/** Gyldige kategorier å velge mellom: budsjettpostene pluss de spesielle. */
export function categoryOptions(s: State): string[] {
  return [...s.budget.cats.map((c) => c.n), ...SPECIAL];
}

export interface MonthSummary {
  month: string;
  /** Forbruk per budsjettpost (positivt tall = brukt) */
  spent: Record<string, number>;
  income: number;
  unknown: number;
  total: number;
}

export function monthsWithData(s: State): string[] {
  return [...new Set(s.bank.tx.map((t) => t.d.slice(0, 7)))].sort().reverse();
}

export function summarize(s: State, month: string): MonthSummary {
  const out: MonthSummary = { month, spent: {}, income: 0, unknown: 0, total: 0 };
  const budgetNames = new Set(s.budget.cats.map((c) => c.n));
  for (const tx of s.bank.tx) {
    if (!tx.d.startsWith(month)) continue;
    const { cat } = categorize(s, tx);
    if (cat === INCOME) out.income += tx.amt;
    else if (cat === UNKNOWN) out.unknown += -tx.amt;
    else if (budgetNames.has(cat)) {
      out.spent[cat] = (out.spent[cat] ?? 0) - tx.amt;
      out.total -= tx.amt;
    }
  }
  return out;
}

export interface MerchantGroup {
  key: string;
  title: string;
  count: number;
  total: number;
  cat: string;
  source: Source;
  person: boolean;
  last: string;
}

/** Grupperer transaksjoner per mottaker, med flest kjøp først. */
export function merchantGroups(s: State): MerchantGroup[] {
  const groups = new Map<string, MerchantGroup>();
  for (const tx of s.bank.tx) {
    const c = categorize(s, tx);
    const g = groups.get(c.key);
    if (g) {
      g.count++;
      g.total += tx.amt;
      if (tx.d > g.last) g.last = tx.d;
    } else {
      groups.set(c.key, { key: c.key, title: tx.title, count: 1, total: tx.amt, cat: c.cat, source: c.source, person: isPersonTransfer(tx), last: tx.d });
    }
  }
  return [...groups.values()].sort((a, b) => b.count - a.count || Math.abs(b.total) - Math.abs(a.total));
}

interface AiItem {
  k: string;
  t: string;
  type: string;
  amt: number;
}

/**
 * Ber synk-Worker-en (Cloudflare Workers AI) foreslå kategori for mottakere som ikke
 * er kategorisert. Bare butikknavn, betalingstype og et typisk beløp sendes – aldri
 * kontonummer eller overføringer til personer.
 */
export async function categorizeWithAI(s: State, baseUrl: string, onProgress?: (done: number, total: number) => void): Promise<number> {
  const pending = merchantGroups(s).filter((g) => g.source === 'none' && !g.person && !(g.key in s.bank.ai));
  const items: AiItem[] = pending.map((g) => ({ k: g.key, t: g.title.slice(0, 80), type: s.bank.tx.find((t) => merchantKey(t) === g.key)?.type.slice(0, 40) ?? '', amt: Math.round(g.total / g.count) }));
  const categories = [...s.budget.cats.map((c) => c.n), INCOME, TRANSFER];
  let answered = 0;

  for (let i = 0; i < items.length; i += 40) {
    const batch = items.slice(i, i + 40);
    const res = await fetch(`${baseUrl}/v1/categorize`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ categories, items: batch }),
    });
    if (!res.ok) throw new Error(res.status === 429 ? 'AI-kvoten for i dag er brukt opp. Prøv igjen i morgen.' : 'AI-kategoriseringen svarte ikke. Prøv igjen litt senere.');
    const data = (await res.json()) as { results?: Record<string, string> };
    for (const it of batch) {
      const cat = data.results?.[it.k];
      if (cat && categories.includes(cat)) {
        s.bank.ai[it.k] = cat;
        answered++;
      } else {
        s.bank.ai[it.k] = AI_NO_ANSWER;
      }
    }
    onProgress?.(Math.min(i + 40, items.length), items.length);
  }
  return answered;
}

/** Antall mottakere som venter på AI. */
export function aiPendingCount(s: State): number {
  return merchantGroups(s).filter((g) => g.source === 'none' && !g.person && !(g.key in s.bank.ai)).length;
}
