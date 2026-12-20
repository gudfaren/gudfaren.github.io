import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  build: {
    outDir: 'dist',
    sourcemap: false,
    minify: 'esbuild',
    cssMinify: true,
    assetsInlineLimit: 0,
  },
  plugins: [
    VitePWA({
      // Egen service worker (src/sw.ts) fordi den også skal vise push-varsler
      strategies: 'injectManifest',
      srcDir: 'src',
      filename: 'sw.ts',
      registerType: 'autoUpdate',
      // Registreres i src/pwa.ts, der oppdateringer også håndteres
      injectRegister: false,
      includeAssets: ['favicon.ico', 'favicon.svg', 'apple-touch-icon-180x180.png'],
      injectManifest: {
        globPatterns: ['**/*.{js,css,html,svg,png,ico,webmanifest}'],
        // Skjermbildene brukes bare i installasjonsdialogen og trengs ikke uten nett
        globIgnores: ['screenshots/**'],
        maximumFileSizeToCacheInBytes: 3 * 1024 * 1024,
      },
      manifest: {
        id: '/',
        name: 'Min økonomi',
        short_name: 'Økonomi',
        description: 'Personlig økonomioversikt: budsjett, forbruk fra Nordea, Nordnet-portefølje, sparemål og netto formue.',
        lang: 'nb',
        dir: 'ltr',
        start_url: '/?kilde=app',
        scope: '/',
        display: 'standalone',
        orientation: 'any',
        // Ingen theme_color her: Chrome på Android farger da etter <meta name="theme-color">,
        // som følger lys og mørk modus. Står den i manifestet, blir den alltid lys.
        theme_color: undefined,
        background_color: '#F4F4F6',
        categories: ['finance', 'productivity'],
        icons: [
          { src: '/pwa-64x64.png', sizes: '64x64', type: 'image/png' },
          { src: '/pwa-192x192.png', sizes: '192x192', type: 'image/png' },
          { src: '/pwa-512x512.png', sizes: '512x512', type: 'image/png' },
          { src: '/maskable-icon-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
        // Gir Chrome på Android og PC en rikere installasjonsdialog med bilder av appen
        screenshots: [
          { src: '/screenshots/mobil-oversikt.png', sizes: '1170x1992', type: 'image/png', form_factor: 'narrow', label: 'Oversikt med netto formue og prognose' },
          { src: '/screenshots/mobil-maal.png', sizes: '1170x1992', type: 'image/png', form_factor: 'narrow', label: 'Prognose for sparemålet' },
          { src: '/screenshots/pc-oversikt.png', sizes: '1280x800', type: 'image/png', form_factor: 'wide', label: 'Oversikt på PC' },
        ],
        shortcuts: [
          { name: 'Budsjett', url: '/#budsjett', icons: [{ src: '/pwa-192x192.png', sizes: '192x192' }] },
          { name: 'Forbruk', url: '/#forbruk', icons: [{ src: '/pwa-192x192.png', sizes: '192x192' }] },
          { name: 'Formue', url: '/#formue', icons: [{ src: '/pwa-192x192.png', sizes: '192x192' }] },
        ],
      },
      devOptions: { enabled: false },
    }),
  ],
});
