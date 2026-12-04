import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import { Button, Card, ModalHeader, Segmented, Text } from '@/components/ui';
import { useDb } from '@/db';
import { importGymBook, previewGymBook, type ImportPreview } from '@/db/import-gymbook';
import { parseGymBookLogs, type GymBookWorkout } from '@/domain/gymbook';
import { formatKg } from '@/domain/training';
import { formatMonthYear, fromDayKey } from '@/lib/date';
import { pickFile } from '@/lib/files';
import { haptic } from '@/lib/haptics';
import { closeModal } from '@/lib/navigation';
import { decodeText } from '@/lib/text-decode';
import { areas, colors, space } from '@/theme/tokens';

type State =
  | { step: 'start' }
  | { step: 'preview'; fileName: string; workouts: GymBookWorkout[]; preview: ImportPreview }
  | { step: 'done'; added: number; existing: number; sets: number };

/** GymBook-Trainings übernehmen: Datei wählen → Vorschau → eine Frage zur Langhantel → fertig. */
export default function ImportGymBook() {
  const db = useDb();
  const [state, setState] = useState<State>({ step: 'start' });
  const [bar, setBar] = useState<'' | 'in' | 'add'>('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const choose = async () => {
    setError(null);
    try {
      const file = await pickFile(['text/csv', 'text/comma-separated-values', 'public.comma-separated-values-text', '*/*']);
      if (!file) return;
      const { workouts } = parseGymBookLogs(decodeText(file.bytes));
      if (workouts.length === 0) throw new Error('In der Datei sind keine Trainings.');
      setBar('');
      setState({ step: 'preview', fileName: file.name, workouts, preview: await previewGymBook(db, workouts) });
    } catch (e) {
      haptic.impact();
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  const run = async () => {
    if (state.step !== 'preview') return;
    setBusy(true);
    setError(null);
    try {
      const res = await importGymBook(db, state.workouts, { fileName: state.fileName, barbellAddKg: bar === 'add' ? 20 : 0 });
      haptic.success();
      setState({ step: 'done', ...res });
    } catch (e) {
      haptic.impact();
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <ScrollView style={styles.root} contentContainerStyle={styles.content}>
      <ModalHeader title="GymBook-Import" />

      {state.step === 'start' ? (
        <>
          <Card>
            <Text variant="headline">So geht’s</Text>
            <Step n={1}>In GymBook den Daten-Export öffnen und die Trainings („Logs“) als CSV exportieren.</Step>
            <Step n={2}>Die Datei „GymBook-Logs-….csv“ in der Dateien-App sichern, z. B. in iCloud Drive.</Step>
            <Step n={3}>Hier auswählen – du siehst erst eine Vorschau, bevor etwas übernommen wird.</Step>
          </Card>
          <Button title="Datei wählen" icon="inbox" onPress={choose} />
        </>
      ) : null}

      {state.step === 'preview' ? (
        <>
          <Card label="Vorschau" icon="training" area="training">
            <Text variant="title">
              {state.preview.workouts} {state.preview.workouts === 1 ? 'Training' : 'Trainings'} · {state.preview.sets} Sätze
            </Text>
            <Text variant="callout" tone="muted">
              {range(state.preview)}
              {state.preview.existing ? ` · ${state.preview.existing} schon übernommen, die bleiben einfach` : ''}
            </Text>
            {state.preview.newExercises.length ? (
              <Text variant="caption" tone="muted">
                Neu angelegt: {state.preview.newExercises.join(', ')}
              </Text>
            ) : (
              <Text variant="caption" tone="muted">
                Alle Übungen sind bekannt.
              </Text>
            )}
          </Card>

          {state.preview.barbellExample ? (
            <Card label="Eine Frage" icon="training" area="training">
              <Text variant="callout">
                Schwerster Langhantel-Satz: {state.preview.barbellExample.exercise}{' '}
                {formatKg(state.preview.barbellExample.weightKg)} kg
                {state.preview.barbellExample.reps ? ` × ${state.preview.barbellExample.reps}` : ''}. War die Stange (20 kg) da
                schon eingerechnet?
              </Text>
              <Segmented
                options={[
                  { value: 'in', label: 'Ja, eingerechnet' },
                  { value: 'add', label: 'Nein, +20 kg' },
                ]}
                value={bar}
                onChange={(v) => setBar(v as 'in' | 'add')}
                color={areas.training.color}
              />
              <Text variant="caption" tone="muted">
                Wichtig für deine Comeback-Prozente. Gilt für alle Langhantel-Übungen.
              </Text>
            </Card>
          ) : null}

          <Button
            title={busy ? 'Übernehme …' : 'Übernehmen'}
            onPress={run}
            disabled={busy || (!!state.preview.barbellExample && bar === '') || state.preview.existing === state.preview.workouts}
          />
          <Button title="Andere Datei" variant="secondary" onPress={choose} />
        </>
      ) : null}

      {state.step === 'done' ? (
        <>
          <Card label="Fertig" icon="check" area="today">
            <Text variant="title">
              {state.added} {state.added === 1 ? 'Training' : 'Trainings'} übernommen
            </Text>
            <Text variant="callout" tone="muted">
              {state.sets} Sätze sind jetzt in deinem Verlauf. Bestwerte und Vorschläge rechnen ab sofort damit.
              {state.existing ? ` ${state.existing} waren schon da.` : ''}
            </Text>
          </Card>
          <Button title="Fertig" onPress={closeModal} />
        </>
      ) : null}

      {error ? (
        <Text variant="callout" tone="danger" align="center">
          {error}
        </Text>
      ) : null}
    </ScrollView>
  );
}

function Step({ n, children }: { n: number; children: string }) {
  return (
    <View style={styles.step}>
      <View style={styles.stepNo}>
        <Text variant="caption" style={{ color: areas.training.color }}>
          {n}
        </Text>
      </View>
      <Text variant="callout" tone="muted" style={{ flex: 1 }}>
        {children}
      </Text>
    </View>
  );
}

function range(p: ImportPreview): string {
  if (!p.firstDay || !p.lastDay) return '';
  const a = formatMonthYear(fromDayKey(p.firstDay));
  const b = formatMonthYear(fromDayKey(p.lastDay));
  return a === b ? a : `${a} – ${b}`;
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  content: { padding: space.lg, paddingBottom: 64, gap: space.md },
  step: { flexDirection: 'row', gap: space.md, alignItems: 'flex-start' },
  stepNo: {
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: areas.training.soft,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 1,
  },
});
