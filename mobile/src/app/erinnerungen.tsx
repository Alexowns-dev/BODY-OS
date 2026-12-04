import { useState } from 'react';
import { Linking, ScrollView, StyleSheet, Switch, View } from 'react-native';

import { Button, Icon, ModalHeader, Segmented, Text, type IconName } from '@/components/ui';
import { useDb } from '@/db';
import { REMINDER_TIMES, type ReminderKind, type ReminderSettings } from '@/domain/reminders';
import {
  ensureReminderPermission,
  getReminderSettings,
  remindersSupported,
  saveReminderSettings,
  syncReminders,
} from '@/features/reminders';
import { haptic } from '@/lib/haptics';
import { areas, colors, radius, space, type Area } from '@/theme/tokens';
import { useResolveColor } from '@/theme/use-color';

const ITEMS: { kind: ReminderKind; icon: IconName; area: Area; title: string; hint: string }[] = [
  {
    kind: 'weigh',
    icon: 'scale',
    area: 'progress',
    title: 'Morgens wiegen',
    hint: 'Kommt nicht, wenn du heute schon gewogen hast.',
  },
  {
    kind: 'food',
    icon: 'food',
    area: 'food',
    title: 'Abends Essen eintragen',
    hint: 'Kommt nicht, wenn dein Tag schon gut eingetragen ist.',
  },
];

/** Erinnerungen: höchstens eine pro Art und Tag, und nur, wenn noch etwas fehlt. */
export default function RemindersScreen() {
  const db = useDb();
  const r = useResolveColor();
  const [settings, setSettings] = useState<ReminderSettings>(getReminderSettings);
  const [denied, setDenied] = useState(false);

  const update = async (kind: ReminderKind, patch: Partial<ReminderSettings[ReminderKind]>) => {
    if (patch.on && !(await ensureReminderPermission())) {
      haptic.impact();
      setDenied(true);
      return;
    }
    setDenied(false);
    haptic.select();
    const next = { ...settings, [kind]: { ...settings[kind], ...patch } };
    setSettings(next);
    saveReminderSettings(next);
    void syncReminders(db);
  };

  return (
    <ScrollView style={styles.root} contentContainerStyle={styles.content}>
      <ModalHeader title="Erinnerungen" />

      {!remindersSupported ? (
        <Text variant="callout" tone="muted">
          Erinnerungen gibt es nur in der App auf dem iPhone.
        </Text>
      ) : null}

      {ITEMS.map((item) => {
        const s = settings[item.kind];
        const tint = areas[item.area];
        return (
          <View key={item.kind} style={styles.card}>
            <View style={styles.head}>
              <View style={[styles.icon, { backgroundColor: tint.soft }]}>
                <Icon name={item.icon} size={15} color={tint.color} />
              </View>
              <Text variant="headline" style={{ flex: 1 }}>
                {item.title}
              </Text>
              <Switch
                value={s.on}
                disabled={!remindersSupported}
                onValueChange={(on) => void update(item.kind, { on })}
                trackColor={{ true: r(colors.accent), false: r(colors.surface2) }}
                accessibilityLabel={item.title}
              />
            </View>
            {s.on ? (
              <Segmented
                options={REMINDER_TIMES[item.kind].map((t) => ({ value: t, label: t }))}
                value={s.time}
                onChange={(time) => void update(item.kind, { time })}
                color={tint.color}
              />
            ) : null}
            <Text variant="caption" tone="muted">
              {item.hint}
            </Text>
          </View>
        );
      })}

      {denied ? (
        <View style={{ gap: space.sm }}>
          <Text variant="callout" tone="warn">
            Mitteilungen sind für BODY OS (bzw. Expo Go) ausgeschaltet. Du kannst sie in den iPhone-Einstellungen erlauben.
          </Text>
          <Button title="iPhone-Einstellungen öffnen" variant="secondary" onPress={() => void Linking.openSettings()} />
        </View>
      ) : null}

      <Text variant="caption" tone="faint" align="center" style={styles.footer}>
        Höchstens eine Erinnerung pro Art und Tag – und nur, wenn noch etwas fehlt.
      </Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  content: { padding: space.lg, paddingBottom: 64, gap: space.md },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.card,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    padding: space.lg,
    gap: space.md,
  },
  head: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  icon: { width: 28, height: 28, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  footer: { marginTop: space.sm, paddingHorizontal: space.lg },
});
