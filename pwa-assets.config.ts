import { defineConfig, minimal2023Preset as preset } from '@vite-pwa/assets-generator/config';

/** Lager alle app-ikoner fra public/favicon.svg: npm run icons */
export default defineConfig({
  headLinkOptions: { preset: '2023' },
  preset: {
    ...preset,
    maskable: { ...preset.maskable, padding: 0.18, resizeOptions: { background: '#0B0B0C' } },
    apple: { ...preset.apple, padding: 0.12, resizeOptions: { background: '#0B0B0C' } },
  },
  images: ['public/favicon.svg'],
});
