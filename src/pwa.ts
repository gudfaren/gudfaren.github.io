/**
 * Gjør siden installerbar som app (PWA) og registrerer service workeren (src/sw.ts),
 * som lar appen starte og virke uten nett og holder den oppdatert.
 */
import { registerSW } from 'virtual:pwa-register';

let reloading = false;

/** Laster inn ny versjon når det ikke avbryter noe du holder på med. */
function reloadWhenSafe(): void {
  if (reloading) return;
  const busy = document.activeElement?.matches('input, textarea, select') || document.documentElement.classList.contains('dlg-open');
  if (!busy) {
    reloading = true;
    location.reload();
    return;
  }
  document.addEventListener(
    'visibilitychange',
    () => {
      if (document.hidden && !reloading) {
        reloading = true;
        location.reload();
      }
    },
    { once: true },
  );
}

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

let deferred: BeforeInstallPromptEvent | null = null;
let installed = false;

const standalone = (): boolean =>
  matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;

const isIos = (): boolean => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

/** Hvordan appen kan installeres akkurat nå. */
export function installState(): 'prompt' | 'ios' | 'installed' | 'none' {
  if (installed || standalone()) return 'installed';
  if (deferred) return 'prompt';
  if (isIos()) return 'ios';
  return 'none';
}

export async function promptInstall(): Promise<void> {
  if (!deferred) return;
  await deferred.prompt();
  const { outcome } = await deferred.userChoice;
  if (outcome === 'accepted') installed = true;
  deferred = null;
}

export function initPwa(onChange: () => void): void {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferred = e as BeforeInstallPromptEvent;
    onChange();
  });
  window.addEventListener('appinstalled', () => {
    installed = true;
    deferred = null;
    onChange();
  });

  registerSW({
    immediate: true,
    // Ny versjon: lastes inn med en gang hvis du ikke skriver i et felt, ellers neste gang appen legges bort
    onNeedReload() {
      reloadWhenSafe();
    },
    onRegisteredSW(_url, registration) {
      if (!registration) return;
      // Installert app gjenopptas i stedet for å lastes på nytt, så se etter ny versjon hver gang den kommer fram
      document.addEventListener('visibilitychange', () => {
        if (!document.hidden) registration.update().catch(() => undefined);
      });
      // Og en gang i timen for faner som står åpne lenge
      setInterval(() => registration.update().catch(() => undefined), 60 * 60 * 1000);
    },
  });

  // Ber om varig lagring, så nettleseren (særlig Safari på iPhone) ikke sletter dataene når den trenger plass
  navigator.storage?.persisted?.().then((p) => {
    if (!p) navigator.storage.persist?.().catch(() => false);
  });
}
