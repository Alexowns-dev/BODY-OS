import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View, type ViewStyle } from 'react-native';

import { haptic } from '@/lib/haptics';
import { colors, radius, space } from '@/theme/tokens';

import { Icon, type IconName } from './Icon';
import { Text } from './Text';

type Props = {
  children: ReactNode;
  /** Kleine Überschrift oben links, z. B. „Training“. */
  label?: string;
  icon?: IconName;
  /** Macht die ganze Karte antippbar (progressive Offenlegung: Details erst auf Wunsch). */
  onPress?: () => void;
  style?: ViewStyle;
};

export function Card({ children, label, icon, onPress, style }: Props) {
  const content = (
    <>
      {label ? (
        <View style={styles.header}>
          {icon ? <Icon name={icon} size={15} color={colors.textMuted} /> : null}
          <Text variant="overline" tone="muted" style={styles.label}>
            {label}
          </Text>
          {onPress ? <Icon name="chevron" size={14} color={colors.textFaint} /> : null}
        </View>
      ) : null}
      {children}
    </>
  );

  if (!onPress) return <View style={[styles.card, style]}>{content}</View>;

  return (
    <Pressable
      accessibilityRole="button"
      onPress={() => {
        haptic.select();
        onPress();
      }}
      style={({ pressed }) => [styles.card, pressed && styles.pressed, style]}>
      {content}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    padding: space.lg,
    gap: space.sm,
  },
  pressed: {
    backgroundColor: colors.surfacePressed,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    marginBottom: space.xs,
  },
  label: {
    flex: 1,
  },
});
