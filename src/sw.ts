/// <reference lib="webworker" />
/**
 * Service worker for Min økonomi, bygget av vite-plugin-pwa (injectManifest).
 *
 * - Alle filer i bygget legges i mellomlageret på forhånd, med versjon, så appen
 *   starter og virker helt uten nett, også første gang etter installasjon.
 * - En ny versjon tas i bruk med en gang den er lastet ned (main.ts laster siden på nytt
 *   når det er trygt), og gamle filer ryddes bort.
 * - Synk, AI og varsler går alltid direkte mot nettet og mellomlagres aldri.
 * - Viser push-varslene (påminnelser) og åpner riktig side når du trykker på dem.
 */
import { CacheableResponsePlugin } from 'workbox-cacheable-response';
import { clientsClaim } from 'workbox-core';
import { ExpirationPlugin } from 'workbox-expiration';
import { cleanupOutdatedCaches, createHandlerBoundToURL, precacheAndRoute } from 'workbox-precaching';
import { NavigationRoute, registerRoute } from 'workbox-routing';
import { CacheFirst, StaleWhileRevalidate } from 'workbox-strategies';

declare const self: ServiceWorkerGlobalScope & { __WB_MANIFEST: (string | { url: string; revision: string | null })[] };

self.skipWaiting();
clientsClaim();

precacheAndRoute(self.__WB_MANIFEST);
cleanupOutdatedCaches();

// Alle sider i appen er samme side (navigasjon med #), så index.html fra mellomlageret svarer på dem
registerRoute(new NavigationRoute(createHandlerBoundToURL('index.html')));

// Skrifttypene fra Google: stilarket oppdateres i bakgrunnen, selve fontfilene endres aldri
registerRoute(
  ({ url }) => url.origin === 'https://fonts.googleapis.com',
  new StaleWhileRevalidate({ cacheName: 'fonts-css' }),
);
registerRoute(
  ({ url }) => url.origin === 'https://fonts.gstatic.com',
  new CacheFirst({
    cacheName: 'fonts',
    plugins: [new CacheableResponsePlugin({ statuses: [0, 200] }), new ExpirationPlugin({ maxEntries: 20, maxAgeSeconds: 365 * 24 * 3600 })],
  }),
);

// Rydder bort mellomlageret fra den gamle, håndskrevne service workeren
self.addEventListener('activate', (event) => {
  event.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k.startsWith('okonomi-v')).map((k) => caches.delete(k)))));
});

/* ---------- Varsler ---------- */

interface PushMessage {
  title: string;
  body: string;
  url: string;
  tag: string;
}

self.addEventListener('push', (event) => {
  let msg: PushMessage = { title: 'Min økonomi', body: '', url: '/', tag: 'okonomi' };
  try {
    if (event.data) msg = { ...msg, ...(event.data.json() as Partial<PushMessage>) };
  } catch {
    if (event.data) msg.body = event.data.text();
  }
  event.waitUntil(
    self.registration.showNotification(msg.title, {
      body: msg.body,
      icon: '/pwa-192x192.png',
      badge: '/pwa-64x64.png',
      tag: msg.tag,
      data: { url: msg.url },
    }),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const target = new URL((event.notification.data as { url?: string } | null)?.url || '/', self.location.origin).href;
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(async (wins) => {
      const win = wins.find((w) => new URL(w.url).origin === self.location.origin);
      if (win) {
        await win.focus();
        return win.navigate(target);
      }
      return self.clients.openWindow(target);
    }),
  );
});
