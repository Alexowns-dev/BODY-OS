import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { haptic } from '@/lib/haptics';
import { areas, colors, radius, space, type Area } from '@/theme/tokens';

import { Icon, type IconName } from './Icon';
import { Text } from './Text';

/** Gruppierte Liste im iOS-Stil (Profil, Daten). */
export function Group({ title, footer, children }: { title: string; footer?: string; children: ReactNode }) {
  const items = Array.isArray(children) ? children : [children];
  return (
    <View style={styles.group}>
      <Text variant="overline" tone="muted" style={styles.groupTitle}>
        {title}
      </Text>
      <View style={styles.groupBox}>
        {items.map((child, i) => (
          <View key={i}>
            {i > 0 ? <View style={styles.separator} /> : null}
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
      <View style={[styles.rowIcon, { backgroundColor: tint?.soft ?? colors.surface2 }]}>
        <Icon name={icon} size={15} color={tint?.color ?? colors.textMuted} />
      </View>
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
  groupTitle: { marginLeft: space.md },
  groupBox: {
    backgroundColor: colors.surface,
    borderRadius: radius.card - 4,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    overflow: 'hidden',
  },
  groupFooter: { marginHorizontal: space.md },
  separator: { height: StyleSheet.hairlineWidth, backgroundColor: colors.border, marginLeft: 56 },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 52, paddingHorizontal: space.md },
  rowIcon: { width: 28, height: 28, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
});
