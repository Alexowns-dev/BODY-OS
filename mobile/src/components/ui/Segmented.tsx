import { Pressable, StyleSheet, View } from 'react-native';

import { haptic } from '@/lib/haptics';
import { colors, radius, space } from '@/theme/tokens';

import { Text } from './Text';

type Props<T extends string> = {
  options: readonly { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
  /** Farbe der Auswahl (Standard: Marken-Grün). */
  color?: string;
  accessibilityLabel?: string;
};

/** Segment-Umschalter (z. B. Zeitraum 1M / 3M / …) – gleich breite Felder, ein Daumen-Tap. */
export function Segmented<T extends string>({ options, value, onChange, color = colors.accent, accessibilityLabel }: Props<T>) {
  return (
    <View style={styles.root} accessibilityRole="tablist" accessibilityLabel={accessibilityLabel}>
      {options.map((o) => {
        const selected = o.value === value;
        return (
          <Pressable
            key={o.value}
            accessibilityRole="tab"
            accessibilityState={{ selected }}
            onPress={() => {
              if (selected) return;
              haptic.select();
              onChange(o.value);
            }}
            style={[styles.item, selected && { backgroundColor: colors.surfacePressed }]}>
            <Text variant="callout" style={{ color: selected ? color : colors.textMuted, fontWeight: selected ? '600' : '500' }}>
              {o.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flexDirection: 'row',
    backgroundColor: colors.surface2,
    borderRadius: radius.field,
    padding: 3,
    gap: 2,
  },
  item: {
    flex: 1,
    height: 34,
    borderRadius: radius.field - 3,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: space.xs,
  },
});
