import type { Exercise } from '@/db/exercises';

/**
 * Brücke zur Übungsauswahl: Ein Bildschirm (z. B. der Plan-Editor) wartet auf eine Auswahl,
 * die Übungsliste meldet sie zurück. Kein globaler Zustand darüber hinaus.
 */
let pending: ((e: Exercise) => void) | null = null;

export function awaitExercisePick(cb: (e: Exercise) => void): void {
  pending = cb;
}

export function deliverExercisePick(e: Exercise): boolean {
  const cb = pending;
  pending = null;
  if (!cb) return false;
  cb(e);
  return true;
}
