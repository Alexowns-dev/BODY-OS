import { StyleSheet, View } from 'react-native';

import { Icon, PressableScale, Text } from '@/components/ui';
import { formatKcal, type Meal } from '@/domain/nutrition';
import { haptic } from '@/lib/haptics';
import { areas, colors, space } from '@/theme/tokens';

/** Kurze Mahlzeit-Namen für Umschalter (passen nebeneinander auf jedes iPhone). */
export const MEAL_SHORT: readonly { value: Meal; label: string }[] = [
  { value: 'breakfast', label: 'Früh' },
  { value: 'lunch', label: 'Mittag' },
  { value: 'dinner', label: 'Abend' },
  { value: 'snack', label: 'Snack' },
];

export const isMeal = (v: unknown): v is Meal =>
  v === 'breakfast' || v === 'lunch' || v === 'dinner' || v === 'snack';

/** Eine Zeile in Such- und Ergebnislisten: Name, Marke · Detail, kcal rechts. */
export function FoodItem({
  name,
  sub,
  kcal,
  kcalHint = 'kcal/100 g',
  favorite,
  onPress,
  onQuickAdd,
  added,
}: {
  name: string;
  sub?: string | null;
  kcal: number;
  kcalHint?: string;
  favorite?: boolean;
  onPress: () => void;
  /** „+“ rechts: trägt sofort mit der gemerkten Menge ein, ohne Mengen-Bildschirm. */
  onQuickAdd?: () => void;
  /** Gerade hinzugefügt – zeigt kurz ein Häkchen. */
  added?: boolean;
}) {
  const main = (
    <PressableScale
      accessibilityRole="button"
      accessibilityLabel={`${name}, ${formatKcal(kcal)} ${kcalHint}`}
      scaleTo={0.98}
      onPress={() => {
        haptic.select();
        onPress();
      }}
      style={styles.row}
      pressedStyle={styles.pressed}>
      <View style={{ flex: 1, gap: 1 }}>
        <View style={styles.nameRow}>
          {favorite ? <Icon name="starFill" size={12} color={areas.food.color} /> : null}
          <Text variant="headline" numberOfLines={1} style={{ flexShrink: 1 }}>
            {name}
          </Text>
        </View>
        {sub ? (
          <Text variant="caption" tone="muted" numberOfLines={1}>
            {sub}
          </Text>
        ) : null}
      </View>
      <View style={styles.kcal}>
        <Text variant="headline" style={{ fontVariant: ['tabular-nums'] }}>
          {formatKcal(kcal)}
        </Text>
        <Text variant="caption" tone="faint" numberOfLines={1}>
          {kcalHint}
        </Text>
      </View>
    </PressableScale>
  );
  if (!onQuickAdd) return main;
  // Geschwister statt verschachtelter Buttons (im Web ungültiges HTML).
  return (
    <View style={styles.wrap}>
      <View style={{ flex: 1 }}>{main}</View>
      <PressableScale
        accessibilityRole="button"
        accessibilityLabel={`${name} direkt eintragen`}
        scaleTo={0.88}
        hitSlop={6}
        disabled={added}
        onPress={onQuickAdd}
        style={[styles.quick, added && styles.quickDone]}>
        <Icon name={added ? 'check' : 'plus'} size={16} color={added ? colors.onAccent : areas.food.color} />
      </PressableScale>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingVertical: space.sm + 2,
    paddingHorizontal: space.md,
    borderRadius: 12,
  },
  pressed: { backgroundColor: colors.surfacePressed },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  kcal: { alignItems: 'flex-end', maxWidth: 120 },
  wrap: { flexDirection: 'row', alignItems: 'center', paddingRight: space.md },
  quick: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: areas.food.soft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  quickDone: { backgroundColor: colors.accent },
});
