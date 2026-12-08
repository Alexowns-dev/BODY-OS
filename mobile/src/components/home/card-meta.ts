import type { IconName } from '@/components/ui';
import { COMEBACK_WEEKS } from '@/domain/comeback';
import type { HomeCard } from '@/domain/home-cards';
import type { Area } from '@/theme/tokens';

/** Name, kurze Erklärung, Symbol und Farbe jeder Karte – im Bearbeiten-Modus und auf den Karten gleich. */
export const CARD_META: Record<HomeCard, { label: string; detail: string; icon: IconName; area: Area }> = {
  coach: { label: 'Coach', detail: 'Gruß und dein Wochenmuster', icon: 'coach', area: 'coach' },
  training: { label: 'Nächste Einheit', detail: 'Nächstes Training aus dem Plan', icon: 'training', area: 'training' },
  weight: { label: 'Gewicht', detail: 'Trend, Tempo und Ziel', icon: 'scale', area: 'progress' },
  comeback: { label: 'Comeback', detail: `Deine ${COMEBACK_WEEKS} Wochen auf einen Blick`, icon: 'flag', area: 'training' },
  meals: { label: 'Mahlzeiten', detail: 'Früh, Mittag, Abend und Snacks', icon: 'food', area: 'food' },
  supplements: { label: 'Supplements', detail: 'Direkt hier abhaken', icon: 'pill', area: 'food' },
  lastWorkout: { label: 'Letztes Training', detail: 'Dauer, Sätze und Watch-Puls', icon: 'history', area: 'training' },
  recovery: { label: 'Erholung', detail: 'Schlaf, Ruhepuls und HRV', icon: 'heart', area: 'progress' },
};
