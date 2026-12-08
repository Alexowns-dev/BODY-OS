import { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, TextInput, View, type TextInputInstance } from 'react-native';

import { Icon, PressableScale, Sheet, Text } from '@/components/ui';
import { useDb } from '@/db';
import {
  addSupplement,
  deleteSupplement,
  takeSupplement,
  untakeSupplement,
  updateSupplement,
  type Supplement,
} from '@/db/supplements';
import { formatTime, fromDayKey, toDayKey } from '@/lib/date';
import { haptic } from '@/lib/haptics';
import { areas, colors, radius, space } from '@/theme/tokens';

const FOOD = areas.food;

/** „heute, 08:15“ · „gestern, 21:02“ · „vor 3 Tagen (02.12.)“ · „noch nie“ */
export function lastTakenText(at: string | null, today: string): string {
  if (!at) return 'noch nie genommen';
  const d = new Date(at);
  const day = toDayKey(d);
  const days = Math.round((fromDayKey(today).getTime() - fromDayKey(day).getTime()) / 86_400_000);
  if (days <= 0) return `zuletzt heute, ${formatTime(d)}`;
  if (days === 1) return `zuletzt gestern, ${formatTime(d)}`;
  return `zuletzt vor ${days} Tagen (${day.slice(8, 10)}.${day.slice(5, 7)}.)`;
}

type Editing = { id: string | null; name: string; dose: string };

/**
 * Supplements unter den Mahlzeiten: abhaken für den angezeigten Tag, darunter, wann zuletzt.
 * Antippen der Zeile → bearbeiten oder entfernen.
 */
export function SupplementCard({ day, today, list, onChange }: { day: string; today: string; list: Supplement[]; onChange: () => void }) {
  const db = useDb();
  const [editing, setEditing] = useState<Editing | null>(null);
  const [error, setError] = useState<string | null>(null);
  const nameInput = useRef<TextInputInstance>(null);
  // Neues Supplement: erst gleitet das Blatt herein, dann kommt die Tastatur – und schiebt den Inhalt im selben Takt hoch.
  const isNew = editing !== null && !editing.id;
  useEffect(() => {
    if (!isNew) return;
    const t = setTimeout(() => nameInput.current?.focus(), 260);
    return () => clearTimeout(t);
  }, [isNew]);

  const toggle = async (s: Supplement) => {
    if (s.takenOnDay) {
      haptic.select();
      await untakeSupplement(db, s.id, day);
    } else {
      haptic.success();
      await takeSupplement(db, s.id, day);
    }
    onChange();
  };

  const save = async () => {
    if (!editing) return;
    try {
      if (editing.id) await updateSupplement(db, editing.id, editing.name, editing.dose);
      else await addSupplement(db, editing.name, editing.dose);
      haptic.success();
      setEditing(null);
      onChange();
    } catch (e) {
      haptic.error();
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  const open = (e: Editing) => {
    setError(null);
    setEditing(e);
  };

  return (
    <View style={styles.card}>
      <View style={styles.header}>
        <View style={styles.icon}>
          <Icon name="pill" size={15} color={FOOD.color} />
        </View>
        <View style={{ flex: 1, gap: 1 }}>
          <Text variant="headline" style={styles.title}>
            Supplements
          </Text>
          {list.length === 0 ? (
            <Text variant="caption" tone="faint">
              Eintragen, was du nimmst – dann siehst du immer, wann zuletzt
            </Text>
          ) : null}
        </View>
        <PressableScale
          accessibilityRole="button"
          accessibilityLabel="Supplement hinzufügen"
          scaleTo={0.9}
          hitSlop={6}
          onPress={() => {
            haptic.select();
            open({ id: null, name: '', dose: '' });
          }}
          style={styles.add}>
          <Icon name="plus" size={17} color={FOOD.color} />
        </PressableScale>
      </View>

      {list.length ? <View style={styles.divider} /> : null}
      {list.map((s, i) => {
        const on = !!s.takenOnDay;
        return (
          <View key={s.id}>
            {i > 0 ? <View style={styles.divider} /> : null}
            <View style={styles.row}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`${s.name} bearbeiten`}
                onPress={() => open({ id: s.id, name: s.name, dose: s.dose ?? '' })}
                style={({ pressed }) => [{ flex: 1, gap: 1 }, pressed && { opacity: 0.6 }]}>
                <Text variant="callout" numberOfLines={1}>
                  {s.name}
                  {s.dose ? <Text variant="callout" tone="muted">{` · ${s.dose}`}</Text> : null}
                </Text>
                <Text variant="caption" tone="muted" numberOfLines={1}>
                  {lastTakenText(s.lastTakenAt, today)}
                </Text>
              </Pressable>
              <PressableScale
                accessibilityRole="checkbox"
                accessibilityState={{ checked: on }}
                accessibilityLabel={`${s.name} ${day === today ? 'heute' : 'an diesem Tag'} genommen`}
                scaleTo={0.88}
                hitSlop={8}
                onPress={() => void toggle(s)}
                style={[styles.check, on && styles.checkOn]}>
                <Icon name="check" size={16} color={on ? colors.bg : colors.textFaint} />
              </PressableScale>
            </View>
          </View>
        );
      })}

      <Sheet
        visible={editing !== null}
        onClose={() => setEditing(null)}
        title={editing?.id ? 'Supplement bearbeiten' : 'Supplement hinzufügen'}
        actions={[
          ...(editing?.name.trim() ? [{ label: 'Speichern', tone: 'primary' as const, onPress: () => void save() }] : []),
          ...(editing?.id
            ? [
                {
                  label: 'Entfernen',
                  tone: 'danger' as const,
                  onPress: async () => {
                    if (!editing?.id) return;
                    await deleteSupplement(db, editing.id);
                    haptic.remove();
                    setEditing(null);
                    onChange();
                  },
                },
              ]
            : []),
        ]}>
        <TextInput
          value={editing?.name ?? ''}
          onChangeText={(name) => editing && setEditing({ ...editing, name })}
          ref={nameInput}
          placeholder="Name, z. B. Vitamin D3 + K2"
          placeholderTextColor={colors.textFaint}
          maxLength={60}
          style={styles.input}
          accessibilityLabel="Name"
        />
        <TextInput
          value={editing?.dose ?? ''}
          onChangeText={(dose) => editing && setEditing({ ...editing, dose })}
          placeholder="Menge (optional), z. B. 1 Kapsel"
          placeholderTextColor={colors.textFaint}
          maxLength={40}
          style={styles.input}
          accessibilityLabel="Menge"
        />
        {error ? (
          <Text variant="callout" tone="danger" align="center">
            {error}
          </Text>
        ) : null}
        {editing?.id ? (
          <Text variant="caption" tone="faint" align="center">
            Entfernen nimmt es aus der Liste – frühere Einnahmen bleiben gespeichert.
          </Text>
        ) : null}
      </Sheet>
    </View>
  );
}

const ICON = 30;

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.glass,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.glassBorder,
    borderTopColor: colors.glassEdge,
    borderRadius: radius.card,
    borderCurve: 'continuous',
    overflow: 'hidden',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingHorizontal: space.lg,
    paddingVertical: space.md,
    backgroundColor: 'rgba(255, 255, 255, 0.035)',
  },
  icon: {
    width: ICON,
    height: ICON,
    borderRadius: 9,
    borderCurve: 'continuous',
    backgroundColor: FOOD.soft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: { fontSize: 18, fontWeight: '700', letterSpacing: 0.1 },
  add: { width: 32, height: 32, borderRadius: 16, backgroundColor: FOOD.soft, alignItems: 'center', justifyContent: 'center' },
  divider: { height: StyleSheet.hairlineWidth * 2, backgroundColor: colors.separator },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    minHeight: 58,
    paddingLeft: space.lg + ICON + space.md,
    paddingRight: space.lg,
    paddingVertical: space.sm,
  },
  check: {
    width: 32,
    height: 32,
    borderRadius: 16,
    borderWidth: 1.5,
    borderColor: colors.separator,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkOn: { backgroundColor: FOOD.color, borderColor: FOOD.color },
  input: {
    color: colors.text,
    fontSize: 16,
    minHeight: 48,
    paddingHorizontal: space.md,
    borderRadius: radius.field,
    backgroundColor: colors.surface2,
  },
});
