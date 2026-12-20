import type { AccountKind } from '../types';

/** Korte navn til nedtrekkslister, slik Nordnet forkorter dem. */
export const KINDS_SHORT: [AccountKind, string][] = [
  ['ASK', 'ASK'],
  ['IKZ', 'IKZ'],
  ['AF', 'AF-konto'],
  ['IPS', 'IPS (pensjon)'],
  ['Annet', 'Annen konto'],
];

/** Kontotypene som kan velges, med navn slik Nordnet bruker dem. */
export const KINDS: [AccountKind, string][] = [
  ['ASK', 'Aksjesparekonto (ASK)'],
  ['IKZ', 'Investeringskonto (IKZ)'],
  ['AF', 'Aksje- og fondskonto (AF)'],
  ['IPS', 'Pensjon (IPS)'],
  ['Annet', 'Annen konto'],
];

/** Skatt på renter og rentefond, og på utbetalinger fra IPS (alminnelig inntekt). */
export const RENTE_SKATT = 22;

/** Kontotyper der aksjeandelen avgjør skattesatsen. */
export const usesEquityShare = (k: AccountKind): boolean => k === 'IKZ' || k === 'AF' || k === 'Annet';

/**
 * Skattesats på gevinst ut fra aksjeandel, slik Nordnet beskriver det for IKZ:
 * 0–20 % aksjer gir rentesats, 80–100 % gir aksjesats, og imellom blandes satsene.
 */
export function blendedRate(eq: number | null | undefined, stockRate: number): number {
  const e = Math.min(100, Math.max(0, eq ?? 100));
  if (e <= 20) return RENTE_SKATT;
  if (e >= 80) return stockRate;
  return (e / 100) * stockRate + (1 - e / 100) * RENTE_SKATT;
}

export interface TaxInput {
  kind: AccountKind;
  value: number;
  dep: number;
  /** Urealisert gevinst på beholdningen (brukes for AF) */
  unreal?: number;
  eq?: number | null;
  stockRate: number;
}

/** Gevinsten som skattes ved uttak eller salg. */
export function taxableGain(x: TaxInput): number {
  if (x.kind === 'AF') return x.unreal ?? Math.max(0, x.value - x.dep);
  return x.value - x.dep;
}

/** Skatten hvis alt tas ut i dag. Skjermingsfradrag er ikke med, så tallet er forsiktig. */
export function taxOnWithdrawal(x: TaxInput): number {
  if (x.kind === 'IPS') return (Math.max(0, x.value) * RENTE_SKATT) / 100;
  const rate = x.kind === 'ASK' ? x.stockRate : blendedRate(x.eq, x.stockRate);
  return (Math.max(0, taxableGain(x)) * rate) / 100;
}

/** Effektiv sats for visning. */
export function rateFor(kind: AccountKind, eq: number | null | undefined, stockRate: number): number {
  if (kind === 'IPS') return RENTE_SKATT;
  if (kind === 'ASK') return stockRate;
  return blendedRate(eq, stockRate);
}

/** Gjetter kontotype ut fra transaksjonstypene i Nordnet-fila. */
export function guessKind(types: Set<string>, texts: string): AccountKind | null {
  if (types.has('PREMIEINNBETALING') || types.has('FORSIKRINGSKOSTNAD')) return 'IKZ';
  if (/\bIPS\b|individuell pensjon/i.test(texts)) return 'IPS';
  return null;
}
