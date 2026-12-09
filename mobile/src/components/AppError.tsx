import type { ErrorBoundaryProps } from 'expo-router';
import { openDatabaseAsync, type SQLiteDatabase } from 'expo-sqlite';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Text } from '@/components/ui/Text';
import { DB_NAME } from '@/db';
import { backupFileName, createRescueBackup } from '@/db/backup';
import { exportAppSettings } from '@/features/app-settings';
import { shareTextFile } from '@/lib/files';
import { colors, radius, space } from '@/theme/tokens';

type SaveState = 'idle' | 'saving' | 'saved' | 'failed';

/**
 * Auffangseite, falls beim Anzeigen etwas Unerwartetes schiefgeht (statt schwarzem Bildschirm oder Absturz).
 * Bewusst schlicht: nur Bausteine, die selbst kaum scheitern können. „Erneut versuchen“ baut die App neu auf –
 * inklusive Datenbank-Update; „Daten sichern“ liest die Datenbank direkt und teilt eine Sicherungsdatei.
 */
export function AppErrorScreen({ error, retry }: ErrorBoundaryProps) {
  const insets = useSafeAreaInsets();
  const [save, setSave] = useState<SaveState>('idle');

  const backup = async () => {
    setSave('saving');
    let db: SQLiteDatabase | null = null;
    try {
      // Eigene Verbindung: Die App selbst ist gerade nicht aufgebaut.
      db = await openDatabaseAsync(DB_NAME, { useNewConnection: true });
      let settings: Record<string, unknown> | undefined;
      try {
        settings = exportAppSettings();
      } catch {
        // Einstellungen sind ein Extra – die Daten zählen.
      }
      const b = await createRescueBackup(db, new Date(), settings);
      await shareTextFile(backupFileName(), JSON.stringify(b), 'application/json');
      setSave('saved');
    } catch {
      setSave('failed');
    } finally {
      await db?.closeAsync().catch(() => {});
    }
  };

  const status =
    save === 'saved'
      ? 'Sicherung erstellt.'
      : save === 'failed'
        ? 'Die Sicherung hat nicht geklappt. Versuch es bitte noch einmal.'
        : null;

  return (
    <ScrollView
      style={styles.root}
      contentContainerStyle={[styles.content, { paddingTop: insets.top + space.xl * 2, paddingBottom: insets.bottom + space.xl }]}>
      <Text variant="title" accessibilityRole="header">
        Hier ist etwas schiefgelaufen
      </Text>
      <Text variant="body" tone="muted" style={styles.text}>
        Deine gespeicherten Einträge bleiben auf dem iPhone. Versuch es noch einmal – hilft das nicht, sichere deine Daten als
        Datei, z. B. in iCloud Drive.
      </Text>

      <View style={styles.buttons}>
        <Pressable
          accessibilityRole="button"
          onPress={() => {
            setSave('idle');
            void retry();
          }}
          style={({ pressed }) => [styles.button, styles.primary, pressed && styles.pressed]}>
          <Text variant="headline" tone="onAccent">
            Erneut versuchen
          </Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ disabled: save === 'saving', busy: save === 'saving' }}
          disabled={save === 'saving'}
          onPress={() => void backup()}
          style={({ pressed }) => [styles.button, styles.secondary, pressed && styles.pressed]}>
          <Text variant="headline">{save === 'saving' ? 'Wird gesichert …' : 'Daten sichern'}</Text>
        </Pressable>
      </View>

      {status ? (
        <Text variant="callout" tone={save === 'failed' ? 'danger' : 'accent'} align="center" accessibilityLiveRegion="polite">
          {status}
        </Text>
      ) : null}

      {/* Für Rückfragen: was genau passiert ist. */}
      <Text variant="caption" tone="faint" selectable numberOfLines={4} style={styles.detail}>
        {error.message || String(error)}
      </Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  content: { paddingHorizontal: space.lg, gap: space.md },
  text: { lineHeight: 23 },
  buttons: { gap: space.sm, marginTop: space.md },
  button: {
    minHeight: 52,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: space.lg,
  },
  primary: { backgroundColor: colors.accent },
  secondary: { backgroundColor: colors.surface2 },
  pressed: { opacity: 0.8 },
  detail: { marginTop: space.xl },
});
