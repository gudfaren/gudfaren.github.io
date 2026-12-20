# Min økonomi

Gratis personlig økonomioversikt på norsk: Nordnet-portefølje (fra CSV-eksport), budsjett i prosent eller kroner, langsiktig mål med skatt og inflasjon, kortsiktige sparemål, netto formue med ASK og bolig, og synk mellom enheter.

**Bruk den:** https://gudfaren.github.io/

## Personvern

- Alt lagres i nettleseren din (localStorage).
- Synk er valgfritt. Slår du det på, får du en kode. Koden brukes til å kryptere dataene i nettleseren (AES-GCM, nøkkel avledet med PBKDF2) før de sendes. Serveren lagrer bare kryptert innhold og en SHA-256 av koden, så ingen kan lese dataene uten koden.

Dette er et regneverktøy, ikke finansiell rådgivning.

## Struktur

```
src/
  main.ts            oppstart, hendelser og omtegning
  state.ts           standardverdier, lagring og migrering av eldre data
  types.ts           typer for hele tilstanden
  format.ts          tall, datoer og tusenskille
  csv.ts             import av Nordnets transaksjonseksport
  sync.ts            synkmotor og kryptering
  calc/              beregninger: portefølje, budsjett, mål, formue
  ui/                komponenter og grafer
  views/             én fil per fane
  styles.css
worker/
  src/index.ts       Cloudflare Worker for synk (D1)
  schema.sql
  wrangler.toml
```

## Utvikling

```bash
npm install
npm run dev          # http://localhost:5173
npm run build        # typesjekk og bygg til dist/
```

Lokal synk: start Worker-en med lokal D1 og pek appen mot den.

```bash
cd worker
npx wrangler d1 execute minokonomi --local --file=schema.sql
npx wrangler dev --local                 # http://localhost:8787
cd ..
VITE_SYNC_URL=http://localhost:8787 npm run dev
```

## Publisering

- **Nettsiden** bygges og publiseres av GitHub Actions ved hver push til `main` (`.github/workflows/deploy.yml`).
- **Synk-Worker-en** publiseres med `cd worker && npx wrangler deploy`, eller ved å lime inn den bygde koden i Cloudflare-dashbordet.
