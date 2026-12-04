import Constants from 'expo-constants';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { Group, Icon, ModalHeader, Row, Segmented, Text } from '@/components/ui';
import { LATEST_VERSION, useDb } from '@/db';
import { ACTIVITY_LEVELS, formatKcal } from '@/domain/nutrition';
import { formatWeight } from '@/domain/weight';
import { getReminderSettings } from '@/features/reminders';
import { loadTargets } from '@/features/targets';
import { haptic } from '@/lib/haptics';
import { useLoad } from '@/lib/use-load';
import { getThemePref, setThemePref, type ThemePref } from '@/theme/theme-setting';
import { areas, colors, radius, space } from '@/theme/tokens';

/** Profil & Einstellungen: gruppierte Liste im iOS-Stil – jede Zeile tut etwas oder sagt ehrlich, wann sie kommt. */
export default function SettingsScreen() {
  const db = useDb();
  const { data } = useLoad(() => loadTargets(db));
  const p = data?.profile;
  const [theme, setTheme] = useState<ThemePref>(getThemePref);
  const t = data?.result.ok ? data.result.targets : null;
  const open = (bereich: 'du' | 'ziel' | 'ernaehrung' | 'training') => router.push({ pathname: '/profil', params: { bereich } });

  const age = p?.birthYear ? `${new Date().getFullYear() - p.birthYear} J.` : null;
  const summary = p
    ? [p.sex === 'male' ? 'Mann' : p.sex === 'female' ? 'Frau' : null, age, p.heightCm ? `${Math.round(p.heightCm)} cm` : null]
        .filter(Boolean)
        .join(' · ')
    : '';
  const activity = ACTIVITY_LEVELS.find((a) => a.value === p?.activity)?.label;

  return (
    <ScrollView style={styles.root} contentContainerStyle={styles.content}>
      <ModalHeader title="Profil" />

      <Pressable
        accessibilityRole="button"
        onPress={() => {
          haptic.select();
          open('du');
        }}
        style={({ pressed }) => [styles.profile, pressed && { backgroundColor: colors.surfacePressed }]}>
        <View style={styles.avatar}>
          {p?.name ? (
            <Text variant="title" style={{ color: areas.today.color }}>
              {p.name.charAt(0).toUpperCase()}
            </Text>
          ) : (
            <Icon name="settings" size={24} color={areas.today.color} />
          )}
        </View>
        <View style={{ flex: 1, gap: 2 }}>
          <Text variant="headline">{p?.name ?? 'Über dich'}</Text>
          <Text variant="caption" tone="muted" numberOfLines={1}>
            {[summary, activity ? `Alltag ${activity.toLowerCase()}` : null].filter(Boolean).join(' · ') ||
              'Name, Körper und Alltag eintragen'}
          </Text>
        </View>
        <Icon name="chevron" size={13} color={colors.textFaint} />
      </Pressable>

      <Group title="Ziele">
        <Row
          icon="flag"
          area="progress"
          label="Gewichtsziel"
          value={
            p?.goalWeightKg != null
              ? `${formatWeight(p.goalWeightKg)} kg · ${formatRate(p.weeklyRateKg ?? -0.5)}/Wo.`
              : 'Festlegen'
          }
          onPress={() => open('ziel')}
        />
        <Row
          icon="flame"
          area="food"
          label="Ernährung"
          value={t ? `${formatKcal(t.kcal)} kcal · ${t.proteinG} g` : 'Profil fehlt'}
          onPress={() => open(t ? 'ernaehrung' : 'du')}
        />
      </Group>

      <Group title="Training">
        <Row
          icon="training"
          area="training"
          label="Trainingswoche"
          value={p?.trainingDays ? `${p.trainingDays}× pro Woche` : 'Festlegen'}
          onPress={() => open('training')}
        />
        <Row icon="list" area="training" label="Übungen" value="Katalog" onPress={() => router.push('/uebungen')} />
      </Group>

      <Group
        title="Verbindungen"
        footer="Beides kommt als Nächstes. Apple Health braucht eine eigene App-Version (Apple-Entwicklerkonto), der Coach einen sicheren Server mit KI-Zugang.">
        <Row icon="today" area="today" label="Apple Health & Watch" value="Bald" />
        <Row icon="coach" area="coach" label="KI-Coach" value="Bald" />
      </Group>

      <View style={styles.group}>
        <Text variant="overline" tone="muted" style={styles.groupTitle}>
          Darstellung
        </Text>
        <Segmented
          options={[
            { value: 'dark', label: 'Dunkel' },
            { value: 'light', label: 'Hell' },
            { value: 'system', label: 'Wie iPhone' },
          ]}
          value={theme}
          onChange={(v) => {
            setTheme(v);
            setThemePref(v);
          }}
          accessibilityLabel="Design"
        />
      </View>

      <Group title="App" footer="Alles liegt lokal auf diesem iPhone. Cloud-Sync kommt mit dem Login.">
        <Row
          icon="bell"
          area="today"
          label="Erinnerungen"
          value={reminderSummary()}
          onPress={() => router.push('/erinnerungen')}
        />
        <Row icon="database" label="Daten & Sicherung" value="Lokal" onPress={() => router.push('/daten')} />
        <Row icon="database" label="Version" value={`${Constants.expoConfig?.version ?? '–'} · DB ${LATEST_VERSION}`} />
      </Group>
    </ScrollView>
  );
}

function reminderSummary(): string {
  const s = getReminderSettings();
  const on = [s.weigh.on ? `Wiegen ${s.weigh.time}` : null, s.food.on ? `Essen ${s.food.time}` : null].filter(Boolean);
  return on.length ? on.join(' · ') : 'Aus';
}

/** −0.75 → „−0,75“ (Tempo-Stufen haben zwei Nachkommastellen). */
function formatRate(rate: number): string {
  if (rate === 0) return '±0';
  return `${rate < 0 ? '−' : '+'}${new Intl.NumberFormat('de-DE', { maximumFractionDigits: 2 }).format(Math.abs(rate))}`;
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  content: { padding: space.lg, paddingBottom: 64, gap: space.xl },
  profile: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    padding: space.md,
    backgroundColor: colors.surface,
    borderRadius: radius.card - 4,
    borderCurve: 'continuous',
  },
  group: { gap: space.sm },
  groupTitle: { marginLeft: space.md },
  avatar: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: areas.today.soft,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
