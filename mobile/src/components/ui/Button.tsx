import { useEffect, useId, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { Easing, ReduceMotion, useAnimatedStyle, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';

import { haptic } from '@/lib/haptics';
import { areas, colors, radius, space, touch, type Area } from '@/theme/tokens';

import { CoachMark } from './CoachMark';
import { Icon, type IconName } from './Icon';
import { PressableScale } from './PressableScale';
import { Text } from './Text';

/** `light`: weiße Hauptaktion einer Kachel (z. B. „Starten“). */
type Variant = 'primary' | 'secondary' | 'light';

type Props = {
  title: string;
  onPress: () => void;
  variant?: Variant;
  icon?: IconName;
  disabled?: boolean;
  /** `compact`: 44 pt hoch, kleinere Schrift – für Knöpfe nebeneinander in einer Karte. */
  size?: 'regular' | 'compact';
  /** Ein heller Glanz läuft beim Öffnen einmal über den Knopf. */
  sheen?: boolean;
};

export function Button({ title, onPress, variant = 'primary', icon, disabled, size = 'regular', sheen }: Props) {
  const compact = size === 'compact';
  const primary = variant === 'primary';
  const light = variant === 'light';
  const fg = primary ? colors.onAccent : light ? colors.bg : colors.text;

  return (
    <PressableScale
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={() => {
        haptic.select();
        onPress();
      }}
      style={[
        styles.base,
        compact && styles.compact,
        primary ? styles.primary : light ? styles.light : styles.secondary,
        disabled && styles.disabled,
      ]}
      pressedStyle={primary ? styles.primaryPressed : light ? styles.lightPressed : styles.secondaryPressed}>
      {sheen && !disabled ? <Sheen /> : null}
      <View style={styles.row}>
        {icon ? <Icon name={icon} size={compact ? 16 : 18} color={fg} /> : null}
        <Text
          variant={compact ? 'callout' : 'headline'}
          tone={primary ? 'onAccent' : 'default'}
          numberOfLines={1}
          style={[compact && styles.compactText, light && { color: colors.bg }]}>
          {title}
        </Text>
      </View>
    </PressableScale>
  );
}

/** Heller Streifen, der einmal von links nach rechts über den Knopf läuft (3 s ab 0,9 s). */
function Sheen() {
  const id = `sheen-${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  const [w, setW] = useState(0);
  const x = useSharedValue(-1.3);
  useEffect(() => {
    if (!w) return;
    x.set(
      withDelay(
        900,
        withTiming(1.3, { duration: 3000, easing: Easing.inOut(Easing.ease), reduceMotion: ReduceMotion.System }),
        ReduceMotion.System,
      ),
    );
  }, [w, x]);
  const style = useAnimatedStyle(() => ({ transform: [{ translateX: x.value * w }] }));
  return (
    <View style={[StyleSheet.absoluteFill, styles.sheenClip]} pointerEvents="none" onLayout={(e) => setW(e.nativeEvent.layout.width)}>
      {w ? (
        <Animated.View style={[StyleSheet.absoluteFill, style]}>
          <Svg width="100%" height="100%">
            <Defs>
              <LinearGradient id={id} x1="0" y1="0" x2="1" y2="0.2">
                <Stop offset="0.35" stopColor="#FFFFFF" stopOpacity={0} />
                <Stop offset="0.5" stopColor="#FFFFFF" stopOpacity={0.7} />
                <Stop offset="0.65" stopColor="#FFFFFF" stopOpacity={0} />
              </LinearGradient>
            </Defs>
            <Rect width="100%" height="100%" fill={`url(#${id})`} />
          </Svg>
        </Animated.View>
      ) : null}
    </View>
  );
}

/** Runder Icon-Button (z. B. Coach oben rechts). */
export function IconButton({
  icon,
  onPress,
  label,
  area,
}: {
  icon: IconName;
  onPress: () => void;
  label: string;
  /** Färbt den Button in der Bereichsfarbe (z. B. Coach = Violett). */
  area?: Area;
}) {
  const tint = area ? areas[area] : null;
  return (
    <PressableScale
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={8}
      scaleTo={0.9}
      onPress={() => {
        haptic.select();
        onPress();
      }}
      style={[
        styles.iconButton,
        tint && { backgroundColor: tint.soft, borderColor: 'transparent' },
        icon === 'coach' && styles.coachButton,
      ]}
      pressedStyle={!tint && styles.secondaryPressed}>
      {icon === 'coach' ? <CoachMark size={34} glow /> : <Icon name={icon} size={20} color={tint?.color ?? colors.text} />}
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  base: {
    minHeight: touch.large,
    borderRadius: radius.pill,
    borderCurve: 'continuous',
    paddingHorizontal: space.xl,
    justifyContent: 'center',
    alignItems: 'center',
  },
  compact: { minHeight: touch.min, paddingHorizontal: space.md },
  compactText: { fontWeight: '600' },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
  },
  primary: { backgroundColor: colors.accent },
  // Ein Hauch dunkler als Weiß, damit der Glanz darüber sichtbar wird.
  light: { backgroundColor: '#ECEEF2', minHeight: 50 },
  lightPressed: { backgroundColor: '#DADDE3' },
  sheenClip: { borderRadius: radius.pill, overflow: 'hidden' },
  primaryPressed: { backgroundColor: colors.accentPressed },
  secondary: {
    backgroundColor: colors.surface2,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  secondaryPressed: { backgroundColor: colors.surfacePressed },
  disabled: { opacity: 0.4 },
  iconButton: {
    width: touch.min,
    height: touch.min,
    borderRadius: radius.pill,
    backgroundColor: colors.surface2,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  // Coach: die Kugel selbst ist der Knopf – ohne Kreis dahinter.
  coachButton: { backgroundColor: 'transparent', borderColor: 'transparent' },
});
