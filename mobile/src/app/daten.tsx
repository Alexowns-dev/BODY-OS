import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import { Group, ModalHeader, Row, Sheet, Text } from '@/components/ui';
import { useDb } from '@/db';
import { backupFileName, createBackup, dataCounts, parseBackup, restoreBackup, summarizeBackup, type Backup } from '@/db/backup';
import { foodCsv, healthCsv, trainingCsv, watchCount, watchCsv, weightsCsv } from '@/db/csv-export';
import { exportAppSettings, importAppSettings } from '@/features/app-settings';
import { syncHealth } from '@/features/health';
import { getHealthSettings, setHealthSettings } from '@/features/health-settings';
import { formatDayShort } from '@/lib/date';
import { pickFile, shareTextFile } from '@/lib/files';
import { haptic } from '@/lib/haptics';
import { kv } from '@/lib/kv';
import { useLoad } from '@/lib/use-load';
import { decodeText } from '@/lib/text-decode';
import { colors, space } from '@/theme/tokens';

const LAST_BACKUP = 'bodyos-last-backup';

type Note = { tone: 'accent' | 'danger'; text: string } | null;

/** Daten & Sicherung: alles lokal – Sicherung als Datei, die du selbst ablegst (z. B. iCloud Drive). */
export default function DataScreen() {
  const db = useDb();
  const [note, setNote] = useState<Note>(null);
  const [pending, setPending] = useState<Backup | null>(null);
  const [lastBackup, setLastBackup] = useState(() => kv.get(LAST_BACKUP));
  const { data: counts, reload } = useLoad(async () => ({ ...(await dataCounts(db)), watch: await watchCount(db) }));

  const run = async (task: () => Promise<string | void>) => {
    setNote(null);
    try {
      const msg = await task();
      if (msg) {
        haptic.success();
        setNote({ tone: 'accent', text: msg });
      }
    } catch (e) {
      haptic.error();
      setNote({ tone: 'danger', text: e instanceof Error ? e.message : String(e) });
    }
  };

  const backup = () =>
    run(async () => {
      const b = await createBackup(db, new Date(), exportAppSettings());
      await shareTextFile(backupFileName(), JSON.stringify(b), 'application/json');
      const now = new Date().toISOString();
      kv.set(LAST_BACKUP, now);
      setLastBackup(now);
    });

  const chooseRestore = () =>
    run(async () => {
      const file = await pickFile(['application/json', 'public.json', '*/*']);
      if (!file) return;
      setPending(parseBackup(decodeText(file.bytes)));
    });

  const confirmRestore = () => {
    const b = pending;
    setPending(null);
    if (!b) return;
    run(async () => {
      await restoreBackup(db, b);
      await importAppSettings(db, b.settings);
      // Apple Health danach einmal voll abgleichen (ein Jahr) – holt auch die Watch-Werte zu den Einheiten neu.
      if (getHealthSettings().enabled) {
        setHealthSettings({ lastSyncAt: null });
        void syncHealth(db, { force: true });
      }
      reload();
      return 'Sicherung wiederhergestellt.';
    });
  };

  const csv = (name: string, make: () => Promise<string>) => run(async () => shareTextFile(name, await make(), 'text/csv'));
  const p = pending ? summarizeBackup(pending) : null;

  return (
    <ScrollView style={styles.root} contentContainerStyle={styles.content}>
      <ModalHeader title="Daten & Sicherung" />

      <Group
        title="Sicherung"
        footer="Eine Datei mit allem: Profil, Gewicht, Training, Essen, Schlaf, Coach-Gespräche und deine Einstellungen (ohne KI-Schlüssel – den trägst du nach einem Umzug neu ein). Im Teilen-Menü „In Dateien sichern“ → iCloud Drive wählen – dann ist nichts verloren, auch wenn das iPhone es ist.">
        <Row
          icon="share"
          area="today"
          label="Sicherung erstellen"
          value={lastBackup ? `Zuletzt ${formatDayShort(new Date(lastBackup))}` : 'Noch nie'}
          onPress={backup}
        />
        <Row icon="restore" label="Wiederherstellen" value="Aus Datei" onPress={chooseRestore} />
      </Group>

      <Group title="Export als Tabelle" footer="CSV für Excel oder Numbers – zum Auswerten oder Weitergeben an Trainer und Arzt.">
        <Row
          icon="scale"
          area="progress"
          label="Gewicht"
          value={plural(counts?.weights, 'Messung', 'Messungen')}
          onPress={() => csv('BODY-OS-Gewicht.csv', () => weightsCsv(db))}
        />
        <Row
          icon="training"
          area="training"
          label="Training"
          value={plural(counts?.workouts, 'Einheit', 'Einheiten')}
          onPress={() => csv('BODY-OS-Training.csv', () => trainingCsv(db))}
        />
        <Row
          icon="food"
          area="food"
          label="Essen"
          value={plural(counts?.foodEntries, 'Eintrag', 'Einträge')}
          onPress={() => csv('BODY-OS-Essen.csv', () => foodCsv(db))}
        />
        <Row
          icon="heart"
          area="today"
          label="Gesundheit"
          value="Schlaf, Schritte, Puls"
          onPress={() => csv('BODY-OS-Gesundheit.csv', () => healthCsv(db))}
        />
        {counts?.watch ? (
          <Row
            icon="heart"
            label="Watch-Trainings"
            value={plural(counts.watch, 'Einheit', 'Einheiten')}
            onPress={() => csv('BODY-OS-Watch-Trainings.csv', () => watchCsv(db))}
          />
        ) : null}
      </Group>

      {note ? (
        <Text variant="callout" tone={note.tone} align="center">
          {note.text}
        </Text>
      ) : null}

      <View style={styles.privacy}>
        <Text variant="caption" tone="faint" align="center">
          Alles liegt nur auf diesem iPhone. BODY OS lädt keine Daten hoch – Dateien gehen nur dorthin, wo du sie im Teilen-Menü
          hinschickst.
        </Text>
      </View>

      <Sheet
        visible={!!pending}
        onClose={() => setPending(null)}
        title="Sicherung wiederherstellen?"
        message={
          p
            ? `Sicherung vom ${formatDayShort(new Date(p.exportedAt))}: ${plural(p.weights, 'Messung', 'Messungen')}, ${plural(p.workouts, 'Training', 'Trainings')}, ${plural(p.foodEntries, 'Essenseintrag', 'Essenseinträge')}.\n\nDas ersetzt alle Daten auf diesem iPhone.`
            : undefined
        }
        actions={[{ label: 'Alles ersetzen', tone: 'danger', onPress: confirmRestore }]}
      />
    </ScrollView>
  );
}

function plural(n: number | undefined, one: string, many: string): string {
  if (n === undefined) return '';
  return `${n.toLocaleString('de-DE')} ${n === 1 ? one : many}`;
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  content: { padding: space.lg, paddingBottom: 64, gap: space.xl },
  privacy: { paddingHorizontal: space.lg },
});
