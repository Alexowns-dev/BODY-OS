import { useFonts } from 'expo-font';
import { DarkTheme, router, Stack, ThemeProvider, type Href } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { SQLiteProvider } from 'expo-sqlite';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { AppState, StyleSheet } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

import * as Crypto from 'expo-crypto';

import { DB_NAME, migrate, useDb } from '@/db';
import { adoptCoachEstimates } from '@/db/food';
import { syncHealth } from '@/features/health';
import { remindersSupported, syncReminders } from '@/features/reminders';
import { clearSharedFiles } from '@/lib/files';
import { setIdGenerator } from '@/lib/id';
import { FONT_FILES } from '@/theme/fonts';
import { areas, colors } from '@/theme/tokens';

SplashScreen.preventAutoHideAsync().catch(() => {});

/** Unerwarteter Fehler irgendwo in der App → ruhige Auffangseite mit „Erneut versuchen“ und „Daten sichern“. */
export { AppErrorScreen as ErrorBoundary } from '@/components/AppError';

// Kryptografisch sichere IDs auf allen Plattformen.
setIdGenerator(Crypto.randomUUID);

function HideSplash() {
  useEffect(() => {
    SplashScreen.hideAsync().catch(() => {});
  }, []);
  return null;
}

/** Apple Health abgleichen; Erinnerungen beim Öffnen und Verlassen der App neu planen (heute Erledigtes fällt weg); Tipp darauf öffnet den Bereich. */
function ReminderSync() {
  const db = useDb();
  useEffect(() => {
    // Apple Health beim Öffnen abgleichen (nur wenn verbunden; höchstens alle paar Minuten).
    void syncHealth(db);
    const health = AppState.addEventListener('change', (s) => {
      if (s === 'active') void syncHealth(db);
    });
    return () => health.remove();
  }, [db]);
  useEffect(() => {
    if (!remindersSupported) return;
    void syncReminders(db);
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active' || s === 'background') void syncReminders(db);
    });
    let tap: { remove(): void } | null = null;
    let cancelled = false;
    void import('expo-notifications').then((N) => {
      if (cancelled) return;
      tap = N.addNotificationResponseReceivedListener((res) => {
        const url = res.notification.request.content.data?.url;
        if (typeof url === 'string' && url.startsWith('/')) router.push(url as Href);
      });
    });
    return () => {
      cancelled = true;
      sub.remove();
      tap?.remove();
    };
  }, [db]);
  return null;
}

export default function RootLayout() {
  // Schriften sind im Update enthalten und in Millisekunden geladen; bei einem Fehler geht es mit der Systemschrift weiter.
  const [fontsLoaded, fontError] = useFonts(FONT_FILES);
  const fontsReady = fontsLoaded || !!fontError;
  // Beim Start liegt kein Teilen-Menü offen: früher geteilte Sicherungen/CSV-Dateien aus dem Cache entfernen.
  useEffect(() => {
    clearSharedFiles();
  }, []);
  const r = (c: string) => c;
  const navTheme = {
    ...DarkTheme,
    colors: {
      ...DarkTheme.colors,
      primary: r(colors.accent),
      background: r(colors.bg),
      card: r(colors.bg),
      text: r(colors.text),
      border: r(colors.border),
    },
  };
  const pushedHeader = {
    headerTintColor: r(colors.accent),
    headerTitleStyle: { color: r(colors.text) },
    headerStyle: { backgroundColor: r(colors.bg) },
    headerShadowVisible: false,
  } as const;

  return (
    <GestureHandlerRootView style={styles.root}>
      <ThemeProvider value={navTheme}>
        <StatusBar style="light" />
        {/* Kinder rendern erst, wenn die Datenbank migriert ist. */}
        <SQLiteProvider
          databaseName={DB_NAME}
          onInit={async (db) => {
            await migrate(db);
            // Frühere „geschätzte“ Coach-Einträge zu echten Lebensmitteln machen – vor der ersten Anzeige,
            // damit Essen-Tab und Suche gleich stimmen. Ein Fehler hier hält die App nie auf.
            await adoptCoachEstimates(db).catch(() => 0);
          }}>
          {fontsReady ? <HideSplash /> : null}
          <ReminderSync />
          {fontsReady ? (
            <Stack screenOptions={{ contentStyle: { backgroundColor: colors.bg } }}>
              <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
              {/* Coach und Einstellungen haben eigene Stapel: Unterseiten gleiten im selben Fenster hinein. */}
              <Stack.Screen name="coach" options={{ headerShown: false, presentation: 'modal' }} />
              <Stack.Screen name="einstellungen" options={{ headerShown: false, presentation: 'modal' }} />
              <Stack.Screen name="gewicht" options={{ headerShown: false, presentation: 'modal' }} />
              <Stack.Screen name="profil" options={{ headerShown: false, presentation: 'modal' }} />
              <Stack.Screen name="daten" options={{ headerShown: false, presentation: 'modal' }} />
              <Stack.Screen name="erinnerungen" options={{ headerShown: false, presentation: 'modal' }} />
              <Stack.Screen name="ringe" options={{ headerShown: false, presentation: 'modal' }} />
              <Stack.Screen name="plaene" options={{ headerShown: false, presentation: 'modal' }} />
              <Stack.Screen name="plan-vorlage" options={{ headerShown: false, presentation: 'modal' }} />
              <Stack.Screen name="plan-bearbeiten" options={{ headerShown: false, presentation: 'modal' }} />
              <Stack.Screen name="schlaf" options={{ headerShown: false, presentation: 'modal' }} />
              <Stack.Screen name="schlaf-verlauf" options={{ headerShown: false, presentation: 'modal' }} />
              <Stack.Screen name="essen-suche" options={{ headerShown: false, presentation: 'modal' }} />
              <Stack.Screen name="essen-menge" options={{ headerShown: false, presentation: 'modal' }} />
              <Stack.Screen name="essen-scan" options={{ headerShown: false, presentation: 'fullScreenModal' }} />
              <Stack.Screen name="essen-etikett" options={{ headerShown: false, presentation: 'fullScreenModal' }} />
              <Stack.Screen name="essen-schnell" options={{ headerShown: false, presentation: 'modal' }} />
              <Stack.Screen
                name="gewicht-verlauf"
                options={{ ...pushedHeader, headerTintColor: r(areas.progress.color), title: 'Messungen', headerBackTitle: 'Zurück' }}
              />
              {/* Laufendes Training: Vollbild, ohne Tabs – Fokus auf die Sätze. */}
              <Stack.Screen
                name="einheit/[id]"
                options={{ headerShown: false, presentation: 'fullScreenModal', gestureEnabled: false }}
              />
              <Stack.Screen name="uebungen" options={{ headerShown: false, presentation: 'modal' }} />
              <Stack.Screen name="uebung-neu" options={{ headerShown: false, presentation: 'modal' }} />
              <Stack.Screen
                name="uebung/[id]"
                options={{ ...pushedHeader, headerTintColor: r(areas.training.color), title: '', headerBackTitle: 'Zurück' }}
              />
              <Stack.Screen
                name="verlauf/[id]"
                options={{ ...pushedHeader, headerTintColor: r(areas.training.color), title: 'Training', headerBackTitle: 'Zurück' }}
              />
            </Stack>
          ) : null}
        </SQLiteProvider>
      </ThemeProvider>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({ root: { flex: 1, backgroundColor: colors.bg } });
