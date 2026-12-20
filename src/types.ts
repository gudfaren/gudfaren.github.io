export interface Tx {
  id: number;
  /** Kontonummeret i Nordnet («Portefølje»-kolonnen) */
  acct?: string;
  d: string;
  ty: string;
  n: string;
  isin: string;
  txt: string;
  q: number;
  px: number;
  fee: number;
  amt: number;
  res: number;
  tot: number;
  bal: number | null;
}

export interface BudgetCategory {
  n: string;
  /** Andel av fast inntekt i prosent (prosentmodus) */
  p: number;
  /** Fast beløp i kroner (kronemodus) */
  k?: number;
  /** Teller som sparing */
  s?: 1;
  /** Teller som sparing mot det langsiktige målet */
  g?: 1;
}

export type BudgetMode = 'pct' | 'kr';

export interface Budget {
  brutto: number;
  netto: number;
  stipend: number;
  leie: number;
  andre: number;
  var: number;
  useVar: boolean;
  mode: BudgetMode;
  month: string;
  actual: Record<string, Record<number, number>>;
  cats: BudgetCategory[];
}

export interface Goal {
  born: number;
  age: number;
  target: number;
  ret: number;
  growth: number;
  infl: number;
  tax: number;
  real: boolean;
  useB: boolean;
  monthly: number;
  useP: boolean;
  start: number;
  basis: number;
}

export interface NamedValue {
  n: string;
  v: number;
}

/** Kontotyper hos Nordnet og andre forvaltere, med ulike skatteregler. */
export type AccountKind = 'ASK' | 'IKZ' | 'AF' | 'IPS' | 'Annet';

export interface FundAccount extends NamedValue {
  /** Innskudd, kan tas ut skattefritt */
  dep: number;
  /** Kontotype, ASK hvis ikke satt */
  t?: AccountKind;
  /** Aksjeandel i prosent (IKZ og AF) */
  eq?: number | null;
}

/** Innstillinger per Nordnet-konto fra CSV-fila, nøkkel er kontonummeret. */
export interface NordnetAccount {
  /** Eget navn, tomt gir standardnavn */
  n: string;
  /** Valgt kontotype, null betyr at gjettet type brukes */
  t: AccountKind | null;
  /** Innskudd overstyrt for hånd, null betyr utregnet fra fila */
  dep: number | null;
  /** Aksjeandel i prosent, null betyr 100 */
  eq: number | null;
}

export interface Home extends NamedValue {
  /** Lån */
  l: number;
}

export interface Worth {
  ask: FundAccount[];
  home: Home[];
  assets: NamedValue[];
  debts: NamedValue[];
}

export interface SavingsGoal {
  n: string;
  /** Mål */
  t: number;
  /** Spart */
  h: number;
  /** Ferdig til, YYYY-MM */
  d: string;
}

export interface HistoryPoint {
  m: string;
  net: number;
  liq: number;
  hv: number;
  debt: number;
}

export interface UiState {
  allTx?: boolean;
  /** Valgt måned i Forbruk-fanen, YYYY-MM */
  spendMonth?: string;
  allBankTx?: boolean;
  allHelp?: boolean;
}

/** Én transaksjon fra en bankeksport (Nordea). */
export interface BankTx {
  /** Unik nøkkel brukt til å fjerne duplikater ved ny import */
  id: string;
  /** Bokføringsdato, YYYY-MM-DD */
  d: string;
  amt: number;
  /** Mottaker eller avsender slik banken skriver det */
  title: string;
  /** Betalingstype, f.eks. «Visa varekjøp/uttak» */
  type: string;
  acct: string;
}

export interface Bank {
  tx: BankTx[];
  /** Kategorier du har valgt selv, per mottaker */
  rules: Record<string, string>;
  /** Forslag fra AI, per mottaker */
  ai: Record<string, string>;
}

export interface State {
  v: number;
  ts: number;
  tx: Tx[];
  manual: Record<string, number | null>;
  ui: UiState;
  budget: Budget;
  goal: Goal;
  saves: SavingsGoal[];
  hist: HistoryPoint[];
  worth: Worth;
  bank: Bank;
  nordnet: Record<string, NordnetAccount>;
}

export interface PortfolioRow {
  name: string;
  isin: string;
  u: number;
  cost: number;
  est: boolean;
  real: number;
  px: number;
  price: number;
  val: number;
  gain: number;
}

/** Én Nordnet-konto regnet ut fra transaksjonene. */
export interface AccountPortfolio {
  acct: string;
  cash: number;
  funds: number;
  total: number;
  /** Netto innskudd (innskudd minus uttak) i fila */
  dep: number;
  unreal: number;
  /** Kontotype gjettet fra transaksjonene, null hvis ukjent */
  guess: AccountKind | null;
  count: number;
}

export interface Portfolio {
  accounts: AccountPortfolio[];
  cash: number;
  real: number;
  fees: number;
  dep: number;
  wd: number;
  plat: number;
  ins: number;
  ret: number;
  first: string | null;
  last: string | null;
  rows: PortfolioRow[];
  funds: number;
  unreal: number;
  total: number;
  cost: number;
}

export interface BudgetSummary {
  base: number;
  vr: number;
  net: number;
  sum: number;
  pct: number;
  saveKr: number;
  save: number;
  goalKr: number;
  left: number;
}

export interface GoalRow {
  age: number;
  c?: number;
  pre: number;
  dep: number;
  k: number;
  l: number;
  tax: number;
  net: number;
  real: number;
}

export interface GoalSummary {
  rows: GoalRow[];
  N: number;
  T: number;
  R: GoalRow;
  need: number;
  m: number;
  start: number;
  /** Egne innskudd i startkapitalen, skattefritt ved uttak */
  basis: number;
  gap: number;
  now: number;
  age0: number;
}

export interface WorthSummary {
  /** Nordnet-kontoer som ikke er pensjon */
  nn: number;
  /** Pensjonskontoer (IPS), låst til pensjonsalder */
  pens: number;
  bank: number;
  ask: number;
  dep: number;
  tax: number;
  hv: number;
  hl: number;
  d: number;
  liq: number;
  a: number;
  debt: number;
  net: number;
  netTax: number;
  eq: number;
}

export interface Model {
  P: Portfolio;
  B: BudgetSummary;
  G: GoalSummary;
  W: WorthSummary;
}
