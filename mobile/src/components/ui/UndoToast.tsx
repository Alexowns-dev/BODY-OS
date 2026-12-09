import { useEffect } from 'react';
import { AccessibilityInfo, Pressable, StyleSheet, View } from 'react-native';
import Animated, { FadeInUp, FadeOutUp } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { haptic } from '@/lib/haptics';
import { colors, radius, space, touch } from '@/theme/tokens';

import { Icon } from './Icon';
import { Text } from './Text';

/** So lange bleibt „Rückgängig“ stehen – genug zum Reagieren, kurz genug, um nicht zu stören. */
const SHOW_MS = 5000;

/**
 * Kurzer Hinweis oben nach dem Löschen: „… gelöscht · Rückgängig“. Verschwindet nach 5 s von selbst.
 * `id` wechselt mit jedem Löschen – dann beginnt die Zeit neu.
 */
export function UndoToast({
  id,
  message,
  color,
  onUndo,
  onHide,
}: {
  id: string | null;
  message: string;
  /** Farbe des „Rückgängig“-Knopfs (Bereichsfarbe). */
  color: string;
  onUndo: () => void;
  onHide: () => void;
}) {
  const insets = useSafeAreaInsets();

  useEffect(() => {
    if (!id) return;
    AccessibilityInfo.announceForAccessibility(`${message}. Rückgängig möglich.`);
    const t = setTimeout(onHide, SHOW_MS);
    return () => clearTimeout(t);
    // Nur bei neuem Löschen neu starten – nicht, wenn sich die Funktionen nebenbei ändern.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  if (!id) return null;
  return (
    <Animated.View
      key={id}
      entering={FadeInUp.duration(220)}
      exiting={FadeOutUp.duration(180)}
      style={[styles.wrap, { top: insets.top + space.sm }]}>
      <View style={styles.toast}>
        <Icon name="trash" size={17} color={colors.textMuted} />
        <Text variant="callout" style={styles.message} numberOfLines={1}>
          {message}
        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Rückgängig"
          hitSlop={8}
          onPress={() => {
            haptic.select();
            onUndo();
          }}
          style={({ pressed }) => [styles.undo, pressed && { opacity: 0.6 }]}>
          <Text variant="headline" style={{ color }}>
            Rückgängig
          </Text>
        </Pressable>
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  wrap: { position: 'absolute', left: space.md, right: space.md },
  toast: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    paddingLeft: space.md,
    paddingRight: space.xs,
    minHeight: touch.min + space.sm,
    borderRadius: radius.card,
    backgroundColor: colors.surface2,
    borderWidth: 1,
    borderColor: colors.cardBorder,
  },
  message: { flex: 1 },
  undo: { minHeight: touch.min, justifyContent: 'center', paddingHorizontal: space.sm },
});
