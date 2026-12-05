import * as Haptics from 'expo-haptics';
import { Platform } from 'react-native';

const enabled = Platform.OS === 'ios' || Platform.OS === 'android';

/**
 * Kurzes haptisches Feedback – überall dieselbe „Sprache“, damit sich die App einheitlich anfühlt:
 * - `select`  Antippen, das etwas öffnet oder umschaltet (Zeilen, Knöpfe, Karten)
 * - `tick`    ein Wert ändert sich schrittweise (Regler, Umschalter, Diagramm ablesen, Wischen)
 * - `snap`    ein Zielwert ist erreicht (Regler rastet am Vorschlag ein)
 * - `success` gespeichert, eingetragen, erledigt
 * - `remove`  etwas wurde gelöscht
 * - `impact`  etwas Größeres startet (Training)
 * - `error`   geht nicht / Eingabe fehlt
 * Im Web stumm. Fehler werden ignoriert (Feedback ist nie kritisch).
 */
export const haptic = {
  select: () => {
    if (enabled) Haptics.selectionAsync().catch(() => {});
  },
  tick: () => {
    if (enabled) Haptics.selectionAsync().catch(() => {});
  },
  snap: () => {
    if (enabled) Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Rigid).catch(() => {});
  },
  success: () => {
    if (enabled) Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
  },
  remove: () => {
    if (enabled) Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
  },
  impact: () => {
    if (enabled) Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
  },
  error: () => {
    if (enabled) Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
  },
};
