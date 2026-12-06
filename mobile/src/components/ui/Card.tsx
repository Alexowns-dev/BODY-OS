import type { ReactNode } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { haptic } from '@/lib/haptics';
import { areas, colors, radius, space, type Area } from '@/theme/tokens';

import { CoachMark } from './CoachMark';
import { Icon, type IconName } from './Icon';
import { PressableScale } from './PressableScale';
import { Text } from './Text';

type Props = {
  children: ReactNode;
  /** Kleine Überschrift oben links, z. B. „Training“. */
  label?: string;
  icon?: IconName;
  /** Bereichsfarbe für Symbol und Überschrift (Wiedererkennung). */
  area?: Area;
  /** Macht die ganze Karte antippbar (progressive Offenlegung: Details erst auf Wunsch). */
  onPress?: () => void;
  style?: StyleProp<ViewStyle>;
};

export function Card({ children, label, icon, area, onPress, style }: Props) {
  const tint = area ? areas[area] : null;
  const content = (
    <>
      {label ? (
        <View style={styles.header}>
          {icon === 'coach' ? (
            <CoachMark size={22} />
          ) : icon ? (
            <View style={[styles.badge, { backgroundColor: tint?.soft ?? colors.surface2 }]}>
              <Icon name={icon} size={13} color={tint?.color ?? colors.textMuted} />
            </View>
          ) : null}
          <Text variant="overline" style={[styles.label, { color: tint?.color ?? colors.textMuted }]}>
            {label}
          </Text>
          {onPress ? <Icon name="chevron" size={13} color={colors.textFaint} /> : null}
        </View>
      ) : null}
      {children}
    </>
  );

  if (!onPress) return <View style={[styles.card, style]}>{content}</View>;

  return (
    <PressableScale
      accessibilityRole="button"
      onPress={() => {
        haptic.select();
        onPress();
      }}
      style={[styles.card, style]}
      pressedStyle={styles.pressed}>
      {content}
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  card: {
    // Dezentes Glas wie im Training-Tab: der Hintergrund-Schein scheint leicht durch.
    backgroundColor: colors.glass,
    borderRadius: radius.card,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.glassBorder,
    borderTopColor: colors.glassEdge,
    paddingHorizontal: space.lg,
    paddingVertical: 14,
    gap: 6,
  },
  pressed: {
    backgroundColor: colors.glassPressed,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    marginBottom: 2,
  },
  badge: {
    width: 22,
    height: 22,
    borderRadius: 6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  label: {
    flex: 1,
  },
});
