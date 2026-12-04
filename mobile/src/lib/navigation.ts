import { router } from 'expo-router';

/** Modal schließen – oder zur Startseite, falls es direkt geöffnet wurde (z. B. per Link). */
export function closeModal(): void {
  if (router.canGoBack()) router.back();
  else router.replace('/');
}
