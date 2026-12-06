import type { Db } from '@/db';
import { getProfile } from '@/db/profile';
import { latestWeight } from '@/db/weights';

/**
 * Ist noch gar nichts eingetragen (kein Geschlecht, Geburtsjahr, keine Größe, kein Gewicht)?
 * Dann zeigt die App das Willkommen-Fenster – so lange, bis dort Daten gespeichert oder eine Sicherung
 * zurückgespielt wurde. Wer es über „Wiederherstellen“ verlässt und zurückkommt, landet wieder dort.
 */
export async function needsWelcome(db: Db): Promise<boolean> {
  const [p, w] = await Promise.all([getProfile(db), latestWeight(db)]);
  return !p.sex && !p.birthYear && !p.heightCm && !w;
}
