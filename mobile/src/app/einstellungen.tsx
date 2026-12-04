import Constants from 'expo-constants';
import { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import { Card, Text } from '@/components/ui';
import { useDb } from '@/db';
import { colors, space } from '@/theme/tokens';

export default function SettingsScreen() {
  const db = useDb();
  const [dbVersion, setDbVersion] = useState<number | null>(null);

  useEffect(() => {
    db.getFirstAsync<{ user_version: number }>('PRAGMA user_version', [])
      .then((row) => setDbVersion(row?.user_version ?? 0))
      .catch(() => setDbVersion(null));
  }, [db]);

  return (
    <ScrollView
      style={styles.root}
      contentInsetAdjustmentBehavior="automatic"
      contentContainerStyle={styles.content}>
      <Card label="Profil" icon="settings">
        <Text variant="callout" tone="muted">
          Die geführte Einrichtung (Körper, Ziel, Training, Essen) folgt in einem der nächsten Schritte.
        </Text>
      </Card>
      <Card label="Daten" icon="database">
        <Row label="Speicherort" value="Lokal auf diesem Gerät" />
        <Row label="Datenbank-Version" value={dbVersion === null ? '…' : String(dbVersion)} />
        <Row label="App-Version" value={Constants.expoConfig?.version ?? '–'} />
      </Card>
    </ScrollView>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.row}>
      <Text variant="callout">{label}</Text>
      <Text variant="callout" tone="muted">
        {value}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  content: { padding: space.lg, gap: space.md },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: space.xs,
  },
});
