import { Children, type ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { haptic } from '@/lib/haptics';
import { areas, colors, radius, space, type Area } from '@/theme/tokens';

import { CoachMark } from './CoachMark';
import { Icon, type IconName } from './Icon';
import { Text } from './Text';

/** Gruppierte Liste im iOS-Stil: eine Glas-Fläche, Einträge durch Haarlinien getrennt. */
export function Group({
  title,
  footer,
  action,
  inset = 0,
  children,
}: {
  title?: string;
  footer?: string;
  /** Kleiner Textlink rechts neben der Überschrift, z. B. „Bearbeiten“. */
  action?: { label: string; onPress: () => void };
  /** Einzug der Trennlinie links; Standard: durchgehend bis zum Rand. */
  inset?: number;
  children: ReactNode;
}) {
  // toArray entfernt null/false – keine doppelten Trennlinien bei bedingten Zeilen.
  const items = Children.toArray(children);
  if (items.length === 0) return null;
  return (
    <View style={styles.group}>
      {title || action ? (
        <View style={styles.groupHead}>
          <Text variant="overline" tone="muted" style={{ flex: 1 }} numberOfLines={1}>
            {title ?? ''}
          </Text>
          {action ? (
            <Pressable
              accessibilityRole="button"
              hitSlop={10}
              onPress={() => {
                haptic.select();
                action.onPress();
              }}>
              <Text variant="callout" tone="accent">
                {action.label}
              </Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}
      <View style={styles.groupBox}>
        {items.map((child, i) => (
          <View key={i}>
            {i > 0 ? <View style={[styles.separator, { marginLeft: inset }]} /> : null}
            {child}
          </View>
        ))}
      </View>
      {footer ? (
        <Text variant="caption" tone="muted" style={styles.groupFooter}>
          {footer}
        </Text>
      ) : null}
    </View>
  );
}

export function Row({
  icon,
  area,
  label,
  value,
  onPress,
}: {
  icon: IconName;
  area?: Area;
  label: string;
  value: string;
  onPress?: () => void;
}) {
  const tint = area ? areas[area] : null;
  return (
    <Pressable
      accessibilityRole={onPress ? 'button' : undefined}
      disabled={!onPress}
      onPress={() => {
        haptic.select();
        onPress?.();
      }}
      style={({ pressed }) => [styles.row, pressed && { backgroundColor: colors.surfacePressed }]}>
      {icon === 'coach' ? (
        <CoachMark size={28} />
      ) : (
        <View style={[styles.rowIcon, { backgroundColor: tint?.soft ?? colors.surface2 }]}>
          <Icon name={icon} size={15} color={tint?.color ?? colors.textMuted} />
        </View>
      )}
      <Text variant="body" style={{ flex: 1 }} numberOfLines={1}>
        {label}
      </Text>
      <Text variant="callout" tone="muted" numberOfLines={1} style={{ flexShrink: 1 }}>
        {value}
      </Text>
      {onPress ? <Icon name="chevron" size={13} color={colors.textFaint} /> : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  group: { gap: space.sm },
  groupHead: { flexDirection: 'row', alignItems: 'center', gap: space.md, marginHorizontal: space.md },
  groupBox: {
    backgroundColor: colors.glass,
    borderRadius: radius.card - 4,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.glassBorder,
    borderTopColor: colors.glassEdge,
    overflow: 'hidden',
  },
  groupFooter: { marginHorizontal: space.md },
  separator: { height: StyleSheet.hairlineWidth * 2, backgroundColor: colors.separator },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 52, paddingHorizontal: space.md },
  rowIcon: { width: 28, height: 28, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
});
