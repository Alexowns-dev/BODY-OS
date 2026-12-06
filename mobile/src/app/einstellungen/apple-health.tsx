import { useState } from 'react';
import { Linking, ScrollView, StyleSheet, View } from 'react-native';

import { Button, Group, Icon, ModalHeader, Row, Text, type IconName } from '@/components/ui';
import { useDb } from '@/db';
import { connectHealth, disconnectHealth, healthSupported, syncHealth, type SyncResult } from '@/features/health';
import { useHealthSettings } from '@/features/health-settings';
import { formatDayShort, formatTime } from '@/lib/date';
import { haptic } from '@/lib/haptics';
import { PushedContext } from '@/lib/navigation';
import { areas, colors, metricColors, radius, space } from '@/theme/tokens';

const READS: { icon: IconName; color: string; label: string; detail: string }[] = [
  { icon: 'moon', color: metricColors.sleep, label: 'Schlaf', detail: 'Dauer, Tief- und REM-Schlaf, Uhrzeiten' },
  { icon: 'steps', color: areas.today.color, label: 'Schritte', detail: 'pro Tag' },
  { icon: 'flame', color: areas.food.color, label: 'Aktive Kalorien', detail: 'pro Tag' },
  { icon: 'heart', color: colors.danger, label: 'Ruhepuls & HRV', detail: 'von der Apple Watch – zeigen, wie erholt du bist' },
  {
    icon: 'training',
    color: areas.training.color,
    label: 'Watch-Trainings & Puls',
    detail: 'startest du auf der Watch ein Training, stehen Puls und Kalorien danach bei deiner Einheit',
  },
  { icon: 'scale', color: areas.progress.color, label: 'Gewicht', detail: 'Messungen deiner Waage kommen herein, deine Eingaben gehen hinaus' },
];

type Note = { tone: 'accent' | 'danger' | 'muted'; text: string } | null;

/** Apple Health & Watch: verbinden, abgleichen, erklären. Geschrieben wird nur dein Gewicht. */
export default function AppleHealthScreen() {
  return (
    <PushedContext.Provider value>
      <AppleHealth />
    </PushedContext.Provider>
  );
}

function AppleHealth() {
  const db = useDb();
  const settings = useHealthSettings();
  const supported = healthSupported();
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<Note>(null);

  const run = async (task: () => Promise<SyncResult>) => {
    setBusy(true);
    setNote(null);
    try {
      const r = await task();
      if (r.status === 'ok') {
        haptic.success();
        setNote({ tone: 'accent', text: r.days ? `${r.days} ${r.days === 1 ? 'Tag' : 'Tage'} aktualisiert.` : 'Alles aktuell.' });
      } else if (r.status === 'permission') {
        setNote({ tone: 'muted', text: 'Noch keine Erlaubnis – tippe auf „Mit Apple Health verbinden“.' });
      } else if (r.status === 'error') {
        haptic.error();
        setNote({ tone: 'danger', text: r.message });
      }
    } catch (e) {
      haptic.error();
      setNote({ tone: 'danger', text: e instanceof Error ? e.message : String(e) });
    } finally {
      setBusy(false);
    }
  };

  const last = settings.lastSyncAt ? new Date(settings.lastSyncAt) : null;

  return (
    <ScrollView style={styles.root} contentContainerStyle={styles.content}>
      <ModalHeader title="Apple Health" />

      <View style={styles.hero}>
        <View style={styles.heroIcon}>
          <Icon name="heart" size={26} color={colors.danger} />
        </View>
        <Text variant="callout" tone="muted" align="center">
          BODY OS liest deine Werte aus Apple Health – von iPhone, Apple Watch und Waage. Hinein schreibt es nur dein Gewicht, das
          du in BODY OS einträgst. Die Daten bleiben auf diesem iPhone; der KI-Coach sieht sie nur, wenn du sie freigibst.
        </Text>
      </View>

      <View style={styles.list}>
        {READS.map((r) => (
          <View key={r.label} style={styles.read}>
            <Icon name={r.icon} size={17} color={r.color} />
            <View style={{ flex: 1 }}>
              <Text variant="body">{r.label}</Text>
              <Text variant="caption" tone="muted">
                {r.detail}
              </Text>
            </View>
          </View>
        ))}
      </View>

      {!supported ? (
        <Text variant="callout" tone="muted" align="center">
          Apple Health gibt es nur in der iPhone-App, nicht in der Browser-Vorschau.
        </Text>
      ) : !settings.enabled ? (
        <Button title={busy ? 'Verbinde …' : 'Mit Apple Health verbinden'} disabled={busy} onPress={() => void run(() => connectHealth(db))} />
      ) : (
        <>
          <Group
            title="Abgleich"
            footer="Passiert automatisch, wenn du die App öffnest. Beim ersten Mal holt BODY OS das letzte Jahr. Selbst eingetragener Schlaf hat Vorrang vor Apple Health. Watch-Trainings werden der Einheit zugeordnet, die zur selben Zeit lief – ohne Watch bleibt die Einheit einfach ohne Puls.">
            <Row
              icon="restore"
              area="today"
              label="Jetzt abgleichen"
              value={last ? `${formatDayShort(last)}, ${formatTime(last)}` : 'Noch nie'}
              onPress={busy ? undefined : () => run(() => syncHealth(db, { force: true }))}
            />
          </Group>
          <Group
            title="Freigaben"
            footer="Welche Werte BODY OS lesen darf, legst du in der Health-App fest: Profilbild → Apps → BODY OS. Fehlt dort etwas, bleibt der Wert hier einfach leer.">
            <Row icon="heart" label="Health-App öffnen" value="" onPress={() => void Linking.openURL('x-apple-health://')} />
            <Row
              icon="close"
              label="Abgleich beenden"
              value="Daten bleiben"
              onPress={() => {
                haptic.select();
                disconnectHealth();
                setNote({ tone: 'muted', text: 'Abgleich beendet. Bisherige Werte bleiben in BODY OS.' });
              }}
            />
          </Group>
        </>
      )}

      {note ? (
        <Text variant="callout" tone={note.tone} align="center">
          {note.text}
        </Text>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  content: { padding: space.lg, paddingBottom: 64, gap: space.xl },
  hero: { alignItems: 'center', gap: space.md, paddingHorizontal: space.sm },
  heroIcon: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: 'rgba(255, 90, 95, 0.14)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  list: { backgroundColor: colors.glass, borderRadius: radius.card - 4, borderCurve: 'continuous', paddingVertical: space.xs },
  read: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.md, paddingVertical: space.sm + 2 },
});
