import type { ReactNode } from 'react';
import { Modal, Pressable, StyleSheet, View } from 'react-native';
import Animated, { SlideInDown, useAnimatedStyle } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { haptic } from '@/lib/haptics';
import { useKeyboardInset } from '@/lib/keyboard';
import { colors, motion, radius, space, touch } from '@/theme/tokens';

import { Text } from './Text';

export type SheetAction = {
  label: string;
  onPress: () => void;
  tone?: 'default' | 'primary' | 'danger';
  selected?: boolean;
};

type Props = {
  visible: boolean;
  onClose: () => void;
  title?: string;
  message?: string;
  actions?: SheetAction[];
  children?: ReactNode;
};

// Abdunklung blendet weich ein, das Sheet federt von unten herein (statt alles zusammen hochzuschieben).
const enter = SlideInDown.springify()
  .damping(motion.spring.damping)
  .stiffness(motion.spring.stiffness)
  .mass(motion.spring.mass);

/** Auswahl-Sheet von unten – mit dem Daumen erreichbar, funktioniert auch im Web. */
export function Sheet({ visible, onClose, title, message, actions = [], children }: Props) {
  const insets = useSafeAreaInsets();
  // Tastatur: das Blatt bleibt unten am Rand, nur sein Inhalt wandert im Takt der Tastatur mit nach oben
  // (eigene Messung statt KeyboardAvoidingView – die rechnet im Modal zu spät und zu wenig).
  const keyboard = useKeyboardInset();
  const rest = insets.bottom + space.lg;
  const lift = useAnimatedStyle(() => ({ paddingBottom: Math.max(rest, keyboard.value + space.lg) }));
  return (
    <Modal visible={visible} transparent animationType="fade" statusBarTranslucent onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose} accessibilityLabel="Schließen" />
      <View style={styles.bottom} pointerEvents="box-none">
        <Animated.View entering={enter} style={[styles.sheet, lift]}>
          <View style={styles.grabber} />
          {title ? (
            <Text variant="headline" align="center">
              {title}
            </Text>
          ) : null}
          {message ? (
            <Text variant="callout" tone="muted" align="center">
              {message}
            </Text>
          ) : null}
          {children}
          <View style={styles.actions}>
            {actions.map((a) => (
              <Pressable
                key={a.label}
                accessibilityRole="button"
                accessibilityState={{ selected: a.selected }}
                onPress={() => {
                  haptic.select();
                  a.onPress();
                }}
                style={({ pressed }) => [
                  styles.action,
                  a.tone === 'primary' && styles.primary,
                  a.selected && styles.selected,
                  pressed && styles.pressed,
                ]}>
                <Text
                  variant="headline"
                  tone={a.tone === 'danger' ? 'danger' : a.tone === 'primary' ? 'onAccent' : a.selected ? 'accent' : 'default'}>
                  {a.label}
                </Text>
              </Pressable>
            ))}
            <Pressable
              accessibilityRole="button"
              onPress={onClose}
              style={({ pressed }) => [styles.action, styles.cancel, pressed && styles.pressed]}>
              <Text variant="headline" tone="muted">
                Abbrechen
              </Text>
            </Pressable>
          </View>
        </Animated.View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(0,0,0,0.6)',
  },
  bottom: { flex: 1, justifyContent: 'flex-end' },
  sheet: {
    backgroundColor: colors.surface,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    borderCurve: 'continuous',
    padding: space.lg,
    paddingTop: space.sm,
    gap: space.md,
    width: '100%',
    maxWidth: 640,
    alignSelf: 'center',
  },
  grabber: {
    alignSelf: 'center',
    width: 36,
    height: 5,
    borderRadius: 3,
    backgroundColor: colors.border,
    marginBottom: space.sm,
  },
  actions: { gap: space.sm, marginTop: space.sm },
  action: {
    minHeight: touch.large,
    borderRadius: radius.field,
    backgroundColor: colors.surface2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primary: { backgroundColor: colors.accent },
  selected: { borderWidth: 1, borderColor: colors.accent },
  cancel: { backgroundColor: 'transparent' },
  pressed: { opacity: 0.7 },
});
