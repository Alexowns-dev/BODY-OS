import { StyleSheet, View } from 'react-native';

import { haptic } from '@/lib/haptics';
import { areas, colors, radius, space, touch, type Area } from '@/theme/tokens';

import { CoachMark } from './CoachMark';
import { Icon, type IconName } from './Icon';
import { PressableScale } from './PressableScale';
import { Text } from './Text';

type Variant = 'primary' | 'secondary';

type Props = {
  title: string;
  onPress: () => void;
  variant?: Variant;
  icon?: IconName;
  disabled?: boolean;
  /** `compact`: 44 pt hoch, kleinere Schrift – für Knöpfe nebeneinander in einer Karte. */
  size?: 'regular' | 'compact';
};

export function Button({ title, onPress, variant = 'primary', icon, disabled, size = 'regular' }: Props) {
  const compact = size === 'compact';
  const primary = variant === 'primary';
  const fg = primary ? colors.onAccent : colors.text;

  return (
    <PressableScale
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={() => {
        haptic.select();
        onPress();
      }}
      style={[styles.base, compact && styles.compact, primary ? styles.primary : styles.secondary, disabled && styles.disabled]}
      pressedStyle={primary ? styles.primaryPressed : styles.secondaryPressed}>
      <View style={styles.row}>
        {icon ? <Icon name={icon} size={compact ? 16 : 18} color={fg} /> : null}
        <Text
          variant={compact ? 'callout' : 'headline'}
          tone={primary ? 'onAccent' : 'default'}
          numberOfLines={1}
          style={compact && styles.compactText}>
          {title}
        </Text>
      </View>
    </PressableScale>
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
