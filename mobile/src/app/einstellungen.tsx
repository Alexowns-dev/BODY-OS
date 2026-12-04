import Constants from 'expo-constants';
import { router } from 'expo-router';
import type { ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { Icon, ModalHeader, Text, type IconName } from '@/components/ui';
import { DEFAULT_REST_SECONDS, LATEST_VERSION, useDb } from '@/db';
import { ACTIVITY_LEVELS, formatKcal } from '@/domain/nutrition';
import { formatClock } from '@/domain/training';
import { formatSigned, formatWeight } from '@/domain/weight';
import { loadTargets } from '@/features/targets';
import { haptic } from '@/lib/haptics';
import { useLoad } from '@/lib/use-load';
import { areas, colors, radius, space, type Area } from '@/theme/tokens';

/** Profil & Einstellungen: gruppierte Liste im iOS-Stil – jede Zeile tut etwas oder sagt ehrlich, wann sie kommt. */
export default function SettingsScreen() {
  const db = useDb();
  const { data } = useLoad(() => loadTargets(db));
  const p = data?.profile;
  const t = data?.result.ok ? data.result.targets : null;
  const edit = () => router.push('/profil');

  const summary = p
    ? [
        p.sex === 'male' ? 'Mann' : p.sex === 'female' ? 'Frau' : null,
        p.birthYear ? `${new Date().getFullYear() - p.birthYear} Jahre` : null,
        p.heightCm ? `${Math.round(p.heightCm)} cm` : null,
        data?.weightKg ? `${formatWeight(data.weightKg)} kg` : null,
      ]
        .filter(Boolean)
        .join(' · ')
    : '';

  return (
    <ScrollView style={styles.root} contentContainerStyle={styles.content}>
      <ModalHeader title="Profil" />

      <Pressable accessibilityRole="button" onPress={edit} style={({ pressed }) => [styles.profile, pressed && { opacity: 0.7 }]}>
        <View style={styles.avatar}>
          <Icon name="settings" size={30} color={areas.today.color} />
        </View>
        <View style={{ flex: 1, gap: 2 }}>
          <Text variant="headline">Dein Comeback</Text>
          <Text variant="callout" tone="muted">
            {summary || 'Profil vervollständigen – daraus berechnet die App deine Ziele.'}
          </Text>
        </View>
        <Icon name="chevron" size={13} color={colors.textFaint} />
      </Pressable>

      <Group title="Ziele">
        <Row
          icon="flag"
          area="progress"
          label="Zielgewicht"
          value={p?.goalWeightKg != null ? `${formatWeight(p.goalWeightKg)} kg` : 'Festlegen'}
          onPress={edit}
        />
        <Row
          icon="progress"
          area="progress"
          label="Tempo"
          value={p?.weeklyRateKg != null ? `${formatSigned(p.weeklyRateKg)} kg/Woche` : '−0,5 kg/Woche'}
          onPress={edit}
        />
        <Row
          icon="flame"
          area="food"
          label="Kalorien / Protein"
          value={t ? `${formatKcal(t.kcal)} kcal · ${t.proteinG} g` : 'Profil fehlt'}
          onPress={edit}
        />
      </Group>

      <Group title="Training">
        <Row
          icon="today"
          area="training"
          label="Alltag"
          value={ACTIVITY_LEVELS.find((a) => a.value === p?.activity)?.label ?? 'Festlegen'}
          onPress={edit}
        />
        <Row icon="training" area="training" label="Trainingstage" value={p?.trainingDays ? `${p.trainingDays}× pro Woche` : 'Festlegen'} onPress={edit} />
        <Row icon="timer" area="training" label="Standard-Pause" value={formatClock(p?.restSeconds ?? DEFAULT_REST_SECONDS)} onPress={edit} />
        <Row icon="list" area="training" label="Übungen" value="Katalog" onPress={() => router.push('/uebungen')} />
      </Group>

      <Group
        title="Verbindungen"
        footer="Apple Health braucht eine eigene App-Version statt Expo Go (Apple-Entwicklerkonto). Der Coach braucht einen KI-Zugang über einen sicheren Server.">
        <Row icon="flame" area="today" label="Apple Health & Watch" value="Schritt 8" />
        <Row icon="coach" area="coach" label="KI-Coach" value="Schritt 4 + 6" />
      </Group>

      <Group title="Daten" footer="Alles liegt lokal auf diesem iPhone. Cloud-Sync kommt mit dem Login.">
        <Row icon="database" label="Speicherort" value="Nur dieses Gerät" />
        <Row icon="database" label="Version" value={`${Constants.expoConfig?.version ?? '–'} · DB ${LATEST_VERSION}`} />
      </Group>
    </ScrollView>
  );
}

function Group({ title, footer, children }: { title: string; footer?: string; children: ReactNode }) {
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

function Row({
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
  root: { flex: 1, backgroundColor: colors.bg },
  content: { padding: space.lg, paddingBottom: 64, gap: space.xl },
  profile: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  avatar: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: areas.today.soft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  group: { gap: space.sm },
  groupTitle: { marginLeft: space.md },
  groupBox: {
    backgroundColor: colors.surface,
    borderRadius: radius.card - 4,
    borderCurve: 'continuous',
    overflow: 'hidden',
  },
  groupFooter: { marginHorizontal: space.md },
  separator: { height: StyleSheet.hairlineWidth, backgroundColor: colors.border, marginLeft: 56 },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 52, paddingHorizontal: space.md },
  rowIcon: { width: 28, height: 28, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
});
