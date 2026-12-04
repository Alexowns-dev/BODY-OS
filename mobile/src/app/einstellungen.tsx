import Constants from 'expo-constants';
import { router } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { Icon, ModalHeader, Text, type IconName } from '@/components/ui';
import { DEFAULT_REST_SECONDS, LATEST_VERSION, useDb } from '@/db';
import { getProfile } from '@/db/profile';
import { formatClock } from '@/domain/training';
import { formatWeight } from '@/domain/weight';
import { describeImport, pickAndImportWeights } from '@/features/import-weights';
import { haptic } from '@/lib/haptics';
import { useLoad } from '@/lib/use-load';
import { areas, colors, radius, space, type Area } from '@/theme/tokens';

/** Profil & Einstellungen: gruppierte Liste im iOS-Stil, nur was wirklich etwas tut. */
export default function SettingsScreen() {
  const db = useDb();
  const [importMessage, setImportMessage] = useState<string | null>(null);
  const { data: profile, reload } = useLoad(() => getProfile(db));

  const importCsv = async () => {
    try {
      const result = await pickAndImportWeights(db);
      if (!result) return;
      haptic.success();
      setImportMessage(describeImport(result));
      reload();
    } catch (e) {
      setImportMessage(e instanceof Error ? e.message : String(e));
    }
  };

  return (
    <ScrollView style={styles.root} contentContainerStyle={styles.content}>
      <ModalHeader title="Profil" />

      <View style={styles.profile}>
        <View style={styles.avatar}>
          <Icon name="settings" size={30} color={areas.today.color} />
        </View>
        <View style={{ flex: 1, gap: 2 }}>
          <Text variant="headline">Dein Comeback</Text>
          <Text variant="callout" tone="muted">
            Die geführte Einrichtung (Körper, Ziel, Trainingstage, Essen) kommt mit dem Coach.
          </Text>
        </View>
      </View>

      <Group title="Körper & Ziel">
        <Row
          icon="flag"
          area="progress"
          label="Zielgewicht"
          value={profile?.goalWeightKg != null ? `${formatWeight(profile.goalWeightKg)} kg` : 'Nicht gesetzt'}
          onPress={() => router.push('/gewicht-ziel')}
        />
        <Row
          icon="scale"
          area="progress"
          label="Größe"
          value={profile?.heightCm != null ? `${Math.round(profile.heightCm)} cm` : 'Nicht gesetzt'}
          onPress={() => router.push('/gewicht-ziel')}
        />
      </Group>

      <Group title="Training">
        <Row icon="timer" area="training" label="Standard-Pause" value={formatClock(DEFAULT_REST_SECONDS)} />
        <Row icon="list" area="training" label="Übungen" value="Katalog" onPress={() => router.push('/uebungen')} />
      </Group>

      <Group title="Daten" footer={importMessage ?? 'Alles liegt lokal auf diesem iPhone. Cloud-Sync kommt mit dem Login.'}>
        <Row icon="history" area="progress" label="Happy Scale importieren" value="CSV" onPress={importCsv} />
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
      <Text variant="body" style={{ flex: 1 }}>
        {label}
      </Text>
      <Text variant="callout" tone="muted">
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
