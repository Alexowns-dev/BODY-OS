import { useEffect, type ReactNode } from 'react';
import { Modal, Platform, Pressable, StyleSheet, View } from 'react-native';
import Animated, {
  Easing,
  SlideInDown,
  useAnimatedReaction,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { haptic } from '@/lib/haptics';
import { useKeyboard } from '@/lib/keyboard';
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
  /**
   * Das Blatt öffnet mit Tastatur (ein Feld darin hat autoFocus): Es kommt dann nicht selbst herein,
   * sondern fährt im selben Takt wie die Tastatur hoch – eine Bewegung, nichts liegt kurz dahinter.
   */
  withKeyboard?: boolean;
  /** Abdunklung dahinter (Standard 0,6) – schwächer, wenn man dahinter etwas live sehen soll. */
  dim?: number;
  /** Beschriftung des unteren Knopfs (Standard „Abbrechen“). */
  cancelLabel?: string;
};

type PanelProps = Omit<Props, 'visible'>;

// Abdunklung blendet weich ein, das Sheet federt von unten herein (statt alles zusammen hochzuschieben).
const enter = SlideInDown.springify()
  .damping(motion.spring.damping)
  .stiffness(motion.spring.stiffness)
  .mass(motion.spring.mass);

/** Auswahl-Sheet von unten – mit dem Daumen erreichbar, funktioniert auch im Web. */
export function Sheet({ visible, ...rest }: Props) {
  return (
    <Modal visible={visible} transparent animationType="fade" statusBarTranslucent onRequestClose={rest.onClose}>
      {/* Der Inhalt wird bei jedem Öffnen neu aufgebaut – so beginnt auch die Tastatur-Bewegung jedes Mal von vorn. */}
      <Panel {...rest} />
    </Modal>
  );
}

const KEYBOARD_EASING = Easing.bezier(0.17, 0.59, 0.4, 0.77);

function Panel({ onClose, title, message, actions = [], children, withKeyboard, dim, cancelLabel = 'Abbrechen' }: PanelProps) {
  const insets = useSafeAreaInsets();
  // Tastatur: das Blatt bleibt unten am Rand, nur sein Inhalt wandert im Takt der Tastatur mit nach oben
  // (eigene Messung statt KeyboardAvoidingView – die rechnet im Modal zu spät und zu wenig).
  const { inset: keyboard, target } = useKeyboard();
  const rest = insets.bottom + space.lg;
  const ride = withKeyboard === true && Platform.OS === 'ios';
  // Mit Tastatur: 0 = Blatt unter dem Rand, 1 = ganz da. Folgt der Tastatur; ist sie einmal oben, bleibt das Blatt stehen.
  const rise = useSharedValue(ride ? 0 : 1);
  const height = useSharedValue(0);
  useAnimatedReaction(
    () => (target.value > 0 ? Math.min(1, keyboard.value / target.value) : 0),
    (p) => {
      if (rise.value < 1 && p > rise.value) rise.value = p;
    },
  );
  useEffect(() => {
    if (!ride) return;
    // Keine Bildschirm-Tastatur (z. B. Hardware-Tastatur): dann gleitet das Blatt allein herein.
    const t = setTimeout(() => {
      if (target.value === 0) rise.value = withTiming(1, { duration: 280, easing: KEYBOARD_EASING });
    }, 350);
    return () => clearTimeout(t);
  }, [ride, rise, target]);
  const lift = useAnimatedStyle(() => ({
    paddingBottom: Math.max(rest, keyboard.value + space.lg),
    // Vor dem ersten Messen sicher unter dem Rand halten.
    transform: [{ translateY: rise.value >= 1 ? 0 : (height.value || 2000) * (1 - rise.value) }],
  }));
  return (
    <>
      <Pressable
        style={[styles.backdrop, dim !== undefined && { backgroundColor: `rgba(0,0,0,${dim})` }]}
        onPress={onClose}
        accessibilityLabel="Schließen"
      />
      <View style={styles.bottom} pointerEvents="box-none">
        <Animated.View
          entering={ride ? undefined : enter}
          onLayout={(e) => {
            if (height.value === 0) height.value = e.nativeEvent.layout.height;
          }}
          style={[styles.sheet, lift]}>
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
              {cancelLabel}
            </Text>
          </Pressable>
        </View>
        </Animated.View>
      </View>
    </>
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
