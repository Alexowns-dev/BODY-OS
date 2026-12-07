import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Icon, Text } from '@/components/ui';
import { useDb } from '@/db';
import { nutritionByDay } from '@/db/food';
import { averageKcal, monthGrid, monthOf, monthRange, shiftMonth } from '@/domain/month-grid';
import { formatKcal } from '@/domain/nutrition';
import { formatMonthYear, fromDayKey } from '@/lib/date';
import { haptic } from '@/lib/haptics';
import { areas, colors, radius, space } from '@/theme/tokens';

const FOOD = areas.food;
const WEEKDAYS = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'];

/**
 * Tagesübersicht für den Essen-Tab: ein Monat, unter jedem Tag die gegessenen kcal (nur wenn etwas eingetragen ist).
 * Antippen springt zu dem Tag. Keine Häkchen, keine Zähler – nur zum Wiederfinden.
 */
export function DayCalendar({ selected, today, onPick }: { selected: string; today: string; onPick: (day: string) => void }) {
  const db = useDb();
  const [month, setMonth] = useState(monthOf(selected));
  const [kcal, setKcal] = useState<Map<string, number> | null>(null);

  useEffect(() => {
    let alive = true;
    const { from, to } = monthRange(month);
    nutritionByDay(db, from, to)
      .then((days) => alive && setKcal(new Map(days.map((d) => [d.day, d.kcal]))))
      .catch(() => alive && setKcal(new Map()));
    return () => {
      alive = false;
    };
  }, [db, month]);

  const canNext = month < monthOf(today);
  const avg = kcal ? averageKcal([...kcal.values()].map((k) => ({ kcal: k }))) : null;
  const go = (delta: number) => {
    haptic.select();
    setKcal(null);
    setMonth((m) => shiftMonth(m, delta));
  };

  return (
    <View style={styles.root}>
      <View style={styles.head}>
        <Pressable accessibilityRole="button" accessibilityLabel="Vorheriger Monat" hitSlop={12} onPress={() => go(-1)} style={styles.nav}>
          <Icon name="chevronLeft" size={18} color={FOOD.color} />
        </Pressable>
        <View style={styles.title}>
          <Text variant="headline" align="center">
            {formatMonthYear(fromDayKey(`${month}-01`))}
          </Text>
          <Text variant="caption" tone="muted" align="center">
            {avg !== null ? `Ø ${formatKcal(avg)} kcal an Tagen mit Einträgen` : kcal ? 'Noch nichts eingetragen' : ' '}
          </Text>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Nächster Monat"
          accessibilityState={{ disabled: !canNext }}
          disabled={!canNext}
          hitSlop={12}
          onPress={() => go(1)}
          style={[styles.nav, !canNext && styles.hidden]}>
          <Icon name="chevron" size={18} color={FOOD.color} />
        </Pressable>
      </View>

      <View style={styles.row}>
        {WEEKDAYS.map((w) => (
          <Text key={w} variant="caption" tone="faint" align="center" style={styles.cell}>
            {w}
          </Text>
        ))}
      </View>

      {monthGrid(month).map((week, i) => (
        <View key={i} style={styles.row}>
          {week.map((day, j) => {
            if (!day) return <View key={j} style={styles.cell} />;
            const future = day > today;
            const value = kcal?.get(day);
            const isSelected = day === selected;
            const label = `${fromDayKey(day).getDate()}.`;
            return (
              <Pressable
                key={day}
                accessibilityRole="button"
                accessibilityLabel={`${label} ${formatMonthYear(fromDayKey(day))}${value ? `, ${formatKcal(value)} kcal` : ''}`}
                accessibilityState={{ selected: isSelected, disabled: future }}
                disabled={future}
                onPress={() => {
                  haptic.select();
                  onPick(day);
                }}
                style={({ pressed }) => [styles.cell, styles.day, isSelected && styles.selected, pressed && styles.pressed]}>
                <Text variant="callout" tone={future ? 'faint' : 'default'} style={day === today && styles.today}>
                  {fromDayKey(day).getDate()}
                </Text>
                <Text variant="caption" tone="muted" style={styles.kcal} numberOfLines={1}>
                  {value ? Math.round(value) : ' '}
                </Text>
              </Pressable>
            );
          })}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { gap: space.xs },
  head: { flexDirection: 'row', alignItems: 'center', marginBottom: space.sm },
  title: { flex: 1, gap: 2 },
  nav: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.glass,
  },
  hidden: { opacity: 0 },
  row: { flexDirection: 'row' },
  cell: { flex: 1 },
  day: {
    alignItems: 'center',
    paddingVertical: 5,
    borderRadius: radius.field,
    borderWidth: 1.5,
    borderColor: 'transparent',
  },
  selected: { borderColor: FOOD.color, backgroundColor: FOOD.soft },
  pressed: { backgroundColor: colors.glass },
  today: { color: FOOD.color, fontWeight: '700' },
  kcal: { fontSize: 10, lineHeight: 13, fontVariant: ['tabular-nums'] },
});
