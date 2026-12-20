import { parseNum } from '../format';
import type { BankTx } from '../types';

/**
 * Leser Nordeas CSV-eksport fra nettbanken (Konto → Last ned transaksjoner).
 *
 *   Bokføringsdato;Beløp;Avsender;Mottaker;Navn;Tittel;Valuta;Betalingstype
 *   2026/12/17;-90,83;1234.56.78901;;;REMA 1000 SENTRUM;NOK;Visa varekjøp/uttak
 *
 * Reserverte (ikke bokførte) transaksjoner hoppes over, fordi de dukker opp igjen
 * med dato og ofte et litt annet beløp når de bokføres.
 */
export function parseNordeaCsv(text: string): { tx: BankTx[]; skipped: number } {
  const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/).filter((l) => l.trim());
  if (!lines.length) throw new Error('Filen er tom.');

  const header = lines[0]!.split(';').map((h) => h.trim().toLowerCase());
  const col = (...names: string[]): number => header.findIndex((h) => names.includes(h));
  const ix = {
    d: col('bokføringsdato', 'dato'),
    amt: col('beløp'),
    from: col('avsender'),
    to: col('mottaker'),
    name: col('navn'),
    title: col('tittel', 'tekst', 'beskrivelse'),
    type: col('betalingstype', 'type'),
  };
  if (ix.d < 0 || ix.amt < 0 || ix.title < 0) {
    throw new Error('Fant ikke kolonnene Bokføringsdato, Beløp og Tittel. Bruk CSV-filen fra Nordea uendret.');
  }

  const seen = new Map<string, number>();
  const tx: BankTx[] = [];
  let skipped = 0;

  for (const line of lines.slice(1)) {
    const p = line.split(';');
    const g = (i: number): string => (i >= 0 ? (p[i] ?? '').trim() : '');
    const rawDate = g(ix.d);
    const m = /^(\d{4})[/.-](\d{2})[/.-](\d{2})$/.exec(rawDate) ?? /^(\d{2})[/.](\d{2})[/.](\d{4})$/.exec(rawDate);
    if (!m) {
      skipped++;
      continue;
    }
    const d = m[1]!.length === 4 ? `${m[1]}-${m[2]}-${m[3]}` : `${m[3]}-${m[2]}-${m[1]}`;
    const amt = parseNum(g(ix.amt));
    const title = (g(ix.title) || g(ix.name)).replace(/\s{2,}/g, ' ');
    const type = g(ix.type);
    const acct = amt < 0 ? g(ix.from) : g(ix.to);

    // Like transaksjoner samme dag (to kaffer à 30 kr) skilles med et løpenummer
    const base = `${d}|${amt}|${title}|${type}|${acct}`;
    const n = (seen.get(base) ?? 0) + 1;
    seen.set(base, n);
    tx.push({ id: `${base}|${n}`, d, amt, title, type, acct });
  }

  if (!tx.length) throw new Error('Fant ingen bokførte transaksjoner i filen.');
  return { tx, skipped };
}

/** Slår sammen ny import med eksisterende transaksjoner uten duplikater. */
export function mergeBankTx(existing: BankTx[], incoming: BankTx[]): { tx: BankTx[]; added: number } {
  const ids = new Set(existing.map((t) => t.id));
  const fresh = incoming.filter((t) => !ids.has(t.id));
  const tx = [...existing, ...fresh].sort((a, b) => (a.d < b.d ? 1 : a.d > b.d ? -1 : 0));
  return { tx, added: fresh.length };
}
