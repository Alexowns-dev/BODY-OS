import { router } from 'expo-router';

/** Modal schließen – oder zur Startseite, falls es direkt geöffnet wurde (z. B. per Link). */
export function closeModal(): void {
  if (router.canGoBack()) router.back();
  else router.replace('/');
}

/** Alle Modals auf einmal schließen (z. B. Suche → Menge → gespeichert) und zurück zum Tab. */
export function closeAllModals(fallback: '/essen' | '/training' = '/essen'): void {
  if (router.canDismiss()) router.dismissAll();
  else router.replace(fallback);
}
