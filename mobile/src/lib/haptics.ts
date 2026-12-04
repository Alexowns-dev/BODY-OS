import * as Haptics from 'expo-haptics';
import { Platform } from 'react-native';

const enabled = Platform.OS === 'ios' || Platform.OS === 'android';

/** Kurzes haptisches Feedback. Im Web stumm. Fehler werden ignoriert (Feedback ist nie kritisch). */
export const haptic = {
  select: () => {
    if (enabled) Haptics.selectionAsync().catch(() => {});
  },
  success: () => {
    if (enabled) Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
  },
  impact: () => {
    if (enabled) Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
  },
};
