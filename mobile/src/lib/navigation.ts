import { router, usePathname } from 'expo-router';
import { createContext, useContext } from 'react';

/**
 * Unterseite, die im selben Fenster hineingleitet (z. B. Einstellungen → Profil):
 * Kopfzeile zeigt „Zurück“ statt „Schließen“.
 */
export const PushedContext = createContext(false);
export const usePushed = () => useContext(PushedContext);

/** Coach-Unterseiten gibt es im Coach und in den Einstellungen – sie bleiben im Fenster, aus dem du kamst. */
export function useCoachBase(): '/coach' | '/einstellungen' {
  return usePathname().startsWith('/einstellungen') ? '/einstellungen' : '/coach';
}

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
