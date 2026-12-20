import { parseNum } from './format';
import type { Tx } from './types';

const COLUMNS = {
  id: 'Id',
  acct: 'Portefølje',
  d: 'Bokføringsdag',
  ty: 'Transaksjonstype',
  n: 'Verdipapir',
  isin: 'ISIN',
  q: 'Antall',
  px: 'Kurs',
  fee: 'Totale Avgifter',
  amt: 'Beløp',
  res: 'Resultat',
  tot: 'Totalt antall',
  bal: 'Saldo',
  txt: 'Transaksjonstekst',
} as const;

function decode(buf: ArrayBuffer): string {
  const u = new Uint8Array(buf);
  const enc = u[0] === 0xff && u[1] === 0xfe ? 'utf-16le' : u[0] === 0xfe && u[1] === 0xff ? 'utf-16be' : 'utf-8';
  return new TextDecoder(enc).decode(u).replace(/^\uFEFF/, '');
}

/** Leser transaksjonseksporten fra Nordnet (UTF-16, tabulator- eller semikolonseparert). */
export function parseNordnetCsv(buf: ArrayBuffer): Tx[] {
  const lines = decode(buf).split(/\r?\n/).filter((l) => l.trim());
  if (!lines.length) throw new Error('Filen er tom.');
  const sep = lines[0]!.includes('\t') ? '\t' : ';';
  const header = lines[0]!.split(sep).map((h) => h.trim());
  const ix = Object.fromEntries(Object.entries(COLUMNS).map(([k, name]) => [k, header.indexOf(name)])) as Record<keyof typeof COLUMNS, number>;
  if (ix.id < 0 || ix.ty < 0 || ix.amt < 0) {
    throw new Error('Fant ikke kolonnene Id, Transaksjonstype og Beløp. Bruk CSV-eksporten fra Nordnet uendret.');
  }

  const tx = lines.slice(1).map((line): Tx => {
    const p = line.split(sep);
    const g = (k: keyof typeof COLUMNS): string => (ix[k] >= 0 ? (p[ix[k]] ?? '').trim() : '');
    const n = (k: keyof typeof COLUMNS): number => parseNum(g(k));
    const bal = g('bal');
    return {
      id: Number(g('id')),
      // Punktum fjernes så kontonummeret kan brukes som nøkkel i tilstanden
      acct: g('acct').replace(/[.\s]/g, '') || undefined,
      d: g('d'),
      ty: g('ty'),
      n: g('n'),
      isin: g('isin'),
      txt: g('txt'),
      q: n('q'),
      px: n('px'),
      fee: n('fee'),
      amt: n('amt'),
      res: n('res'),
      tot: n('tot'),
      bal: bal === '' ? null : parseNum(bal),
    };
  }).filter((t) => t.id);

  if (!tx.length) throw new Error('Filen inneholder ingen transaksjoner.');
  return tx;
}
