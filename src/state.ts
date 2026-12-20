import type { State } from './types';

const STORAGE_KEY = 'oko-data';
export const SCHEMA_VERSION = 8;

function currentMonth(): string {
  return new Date().toISOString().slice(0, 7);
}

export function defaults(): State {
  return {
    v: SCHEMA_VERSION,
    ts: 0,
    tx: [],
    manual: {},
    ui: { allTx: false },
    budget: {
      brutto: 0,
      netto: 0,
      stipend: 0,
      leie: 0,
      andre: 0,
      var: 0,
      useVar: false,
      mode: 'pct',
      month: currentMonth(),
      actual: {},
      cats: [
        { n: 'Bolig', p: 30 },
        { n: 'Mat og dagligvarer', p: 15 },
        { n: 'Transport', p: 5 },
        { n: 'Telefon og abonnementer', p: 3 },
        { n: 'Trening og helse', p: 4 },
        { n: 'Klær og utstyr', p: 3 },
        { n: 'Fritid og sosialt', p: 7 },
        { n: 'Studier', p: 3 },
        { n: 'Buffer', p: 5, s: 1 },
        { n: 'Langsiktig investering', p: 15, s: 1, g: 1 },
        { n: 'Boligsparing', p: 10, s: 1 },
      ],
    },
    goal: {
      born: 2000,
      age: 60,
      target: 1_000_000,
      ret: 7,
      growth: 3,
      infl: 2,
      tax: 37.84,
      real: false,
      useB: true,
      monthly: 0,
      useP: true,
      start: 0,
      basis: 0,
    },
    saves: [],
    hist: [],
    bank: { tx: [], rules: {}, ai: {} },
    nordnet: {},
    worth: {
      ask: [{ n: 'Aksjesparekonto (ASK)', v: 0, dep: 0, t: 'ASK' }],
      home: [{ n: 'Bolig', v: 0, l: 0 }],
      assets: [
        { n: 'Brukskonto', v: 0 },
        { n: 'Sparekonto / buffer', v: 0 },
        { n: 'Forskuddsbetalt husleie / depositum', v: 0 },
      ],
      debts: [
        { n: 'Studielån', v: 0 },
        { n: 'Kredittkort', v: 0 },
      ],
    },
  };
}

type Loose = Record<string, unknown>;

/**
 * Fyller inn manglende felt og migrerer eldre lagrede versjoner,
 * slik at data fra alle tidligere versjoner av siden fortsatt virker.
 */
export function normalize(input: unknown): State {
  const def = defaults();
  if (!input || typeof input !== 'object') return def;
  const s = input as Loose & Partial<State>;

  for (const key of Object.keys(def) as (keyof State)[]) {
    if (s[key] == null) (s as Loose)[key] = structuredClone(def[key]);
  }

  const b = s.budget as State['budget'] & { skatt?: number };
  if (b.netto == null) b.netto = b.brutto ? Math.round(b.brutto * (1 - (b.skatt || 0) / 100)) : 0;
  delete b.skatt;
  for (const k of ['leie', 'var', 'stipend', 'andre', 'brutto'] as const) if (b[k] == null) b[k] = 0;
  if (b.mode !== 'kr') b.mode = 'pct';
  if (!b.month) b.month = currentMonth();
  if (!b.actual) b.actual = {};
  if (!Array.isArray(b.cats)) b.cats = def.budget.cats;

  for (const k of ['ask', 'home', 'assets', 'debts'] as const) {
    if (!Array.isArray(s.worth![k])) (s.worth as unknown as Loose)[k] = structuredClone(def.worth[k]);
  }
  for (const k of Object.keys(def.goal) as (keyof State['goal'])[]) {
    if (s.goal![k] == null) (s.goal as unknown as Loose)[k] = def.goal[k];
  }

  const bank = s.bank as Partial<State['bank']>;
  if (!Array.isArray(bank.tx)) bank.tx = [];
  if (!bank.rules || typeof bank.rules !== 'object') bank.rules = {};
  if (!bank.ai || typeof bank.ai !== 'object') bank.ai = {};

  if (!s.nordnet || typeof s.nordnet !== 'object' || Array.isArray(s.nordnet)) s.nordnet = {};

  // Fjernede funksjoner fra tidligere versjoner
  for (const k of ['stocks', 'an', 'autoF', 'autoFH']) delete (s as Loose)[k];

  s.v = SCHEMA_VERSION;
  return s as State;
}

export function loadLocal(): State {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return normalize(raw ? JSON.parse(raw) : null);
  } catch {
    return defaults();
  }
}

export function saveLocal(state: State): boolean {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    return true;
  } catch {
    return false;
  }
}

export function clearLocal(): void {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    /* ignorert */
  }
}

/** Leser en verdi via punktsti, f.eks. "budget.cats.2.p". */
export function getPath(obj: unknown, path: string): unknown {
  return path.split('.').reduce<unknown>((o, k) => (o == null ? o : (o as Loose)[k]), obj);
}

/** Setter en verdi via punktsti og oppretter mellomledd ved behov. */
export function setPath(obj: unknown, path: string, value: unknown): void {
  const keys = path.split('.');
  let o = obj as Loose;
  for (let i = 0; i < keys.length - 1; i++) {
    const k = keys[i]!;
    if (o[k] == null || typeof o[k] !== 'object') o[k] = {};
    o = o[k] as Loose;
  }
  o[keys[keys.length - 1]!] = value;
}
