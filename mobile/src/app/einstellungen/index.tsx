import Constants from 'expo-constants';
import { router } from 'expo-router';

import { Image, Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { Group, Icon, ModalHeader, Row, Text } from '@/components/ui';
import { LATEST_VERSION, useDb } from '@/db';
import { ACTIVITY_LEVELS, formatKcal } from '@/domain/nutrition';
import { formatWeight } from '@/domain/weight';
import { RING_INFO, type RingMetric } from '@/domain/rings';
import { coachReady, useCoachAi, type CoachAiSettings } from '@/features/coach-ai';
import { healthSupported } from '@/features/health';
import { DESIGN_LABEL, requestDesignSheet, useHomeDesign } from '@/features/home-design';
import { pickProfilePhoto, removeProfilePhoto, useProfilePhoto } from '@/features/profile-photo';
import { useHealthSettings } from '@/features/health-settings';
import { getReminderSettings } from '@/features/reminders';
import { useRingSettings } from '@/features/ring-settings';
import { loadTargets } from '@/features/targets';
import { haptic } from '@/lib/haptics';
import { closeModal } from '@/lib/navigation';
import { useLoad } from '@/lib/use-load';
import { areas, colors, radius, space } from '@/theme/tokens';

/** Profil & Einstellungen: gruppierte Liste im iOS-Stil – jede Zeile tut etwas oder sagt ehrlich, wann sie kommt. */
export default function SettingsScreen() {
  const db = useDb();
  const { data } = useLoad(() => loadTargets(db));
  const p = data?.profile;
  const rings = useRingSettings();
  const homeDesign = useHomeDesign().design;
  const coach = useCoachAi();
  const health = useHealthSettings();
  const photo = useProfilePhoto();
  const choosePhoto = () => {
    pickProfilePhoto().catch(() => {});
  };
  const t = data?.result.ok ? data.result.targets : null;
  const open = (bereich: 'du' | 'ziel' | 'ernaehrung' | 'training') => router.push({ pathname: '/einstellungen/profil', params: { bereich } });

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
          {photo ? (
            <Image source={{ uri: photo }} style={styles.avatarPhoto} accessibilityIgnoresInvertColors />
          ) : p?.name ? (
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

      <Group title="Profilbild" footer="Erscheint oben auf „Heute“. Bleibt nur auf diesem iPhone und gehört nicht zur Sicherung.">
        <Row icon="camera" area="today" label="Profilbild" value={photo ? 'Ändern' : 'Aus Fotos wählen'} onPress={choosePhoto} />
        {photo ? <Row icon="trash" label="Profilbild entfernen" value="" onPress={removeProfilePhoto} /> : null}
      </Group>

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
        <Row icon="list" area="training" label="Übungen" value="Katalog" onPress={() => router.push('/einstellungen/uebungen')} />
      </Group>

      <Group
        title="Verbindungen"
        footer="Apple Health: BODY OS liest deine Werte und trägt nur dein Gewicht ein. Der KI-Coach läuft mit deinem eigenen Anthropic-Schlüssel.">
        <Row
          icon="heart"
          area="today"
          label="Apple Health & Watch"
          value={health.enabled ? 'Verbunden' : healthSupported() ? 'Verbinden' : 'Nur iPhone-App'}
          onPress={() => router.push('/einstellungen/apple-health')}
        />
        <Row icon="coach" area="coach" label="KI-Coach" value={coachSummary(coach)} onPress={() => router.push('/einstellungen/ki-coach')} />
      </Group>

      <Group title="Heute">
        <Row icon="rings" area="today" label="Ringe anpassen" value={ringSummary(rings)} onPress={() => router.push('/einstellungen/ringe')} />
        <Row
          icon="star"
          area="today"
          label="Design"
          value={DESIGN_LABEL[homeDesign]}
          onPress={() => {
            // Zurück zu „Heute“ – dort öffnet die Auswahl unten, der obere Bereich bleibt dahinter sichtbar.
            requestDesignSheet();
            closeModal();
          }}
        />
      </Group>

      <Group title="App">
        <Row
          icon="bell"
          area="today"
          label="Erinnerungen"
          value={reminderSummary()}
          onPress={() => router.push('/einstellungen/erinnerungen')}
        />
        <Row icon="database" label="Daten & Sicherung" value="Lokal" onPress={() => router.push('/einstellungen/daten')} />
        <Row icon="shield" label="Datenschutz & Quellen" value="" onPress={() => router.push('/einstellungen/rechtliches')} />
        <Row icon="database" label="Version" value={`${Constants.expoConfig?.version ?? '–'} · DB ${LATEST_VERSION}`} />
      </Group>
    </ScrollView>
  );
}

function ringSummary(rings: RingMetric[]): string {
  return rings.length > 2 ? `${rings.length} Ringe` : rings.map((r) => RING_INFO[r].label).join(' · ');
}

function coachSummary(s: CoachAiSettings): string {
  if (!s.enabled) return 'Aus';
  return coachReady(s) ? 'Aktiv' : 'Einrichten';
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
    backgroundColor: colors.glass,
    borderRadius: radius.card - 4,
    borderCurve: 'continuous',
  },
  avatar: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: areas.today.soft,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  avatarPhoto: { width: '100%', height: '100%' },
});
