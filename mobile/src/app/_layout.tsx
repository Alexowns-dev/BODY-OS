import { DarkTheme, Stack, ThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { SQLiteProvider } from 'expo-sqlite';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';

import * as Crypto from 'expo-crypto';

import { DB_NAME, migrate } from '@/db';
import { setIdGenerator } from '@/lib/id';
import { areas, colors } from '@/theme/tokens';

SplashScreen.preventAutoHideAsync().catch(() => {});

const navTheme = {
  ...DarkTheme,
  colors: {
    ...DarkTheme.colors,
    primary: colors.accent,
    background: colors.bg,
    card: colors.bg,
    text: colors.text,
    border: colors.border,
  },
};

// Kryptografisch sichere IDs auf allen Plattformen.
setIdGenerator(Crypto.randomUUID);

const pushedHeader = {
  headerTintColor: colors.accent,
  headerTitleStyle: { color: colors.text },
  headerStyle: { backgroundColor: colors.bg },
  headerShadowVisible: false,
} as const;

function HideSplash() {
  useEffect(() => {
    SplashScreen.hideAsync().catch(() => {});
  }, []);
  return null;
}

export default function RootLayout() {
  return (
    <ThemeProvider value={navTheme}>
      <StatusBar style="light" />
      {/* Kinder rendern erst, wenn die Datenbank migriert ist. */}
      <SQLiteProvider
        databaseName={DB_NAME}
        onInit={async (db) => {
          await migrate(db);
        }}>
        <HideSplash />
        <Stack screenOptions={{ contentStyle: { backgroundColor: colors.bg } }}>
          <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
          <Stack.Screen
            name="coach"
            options={{
              headerShown: false,
              presentation: 'formSheet',
              sheetAllowedDetents: [0.6, 1],
              sheetGrabberVisible: true,
              sheetCornerRadius: 28,
              contentStyle: { backgroundColor: colors.surface },
            }}
          />
          <Stack.Screen name="einstellungen" options={{ headerShown: false, presentation: 'modal' }} />
          <Stack.Screen name="gewicht" options={{ headerShown: false, presentation: 'modal' }} />
          <Stack.Screen name="profil" options={{ headerShown: false, presentation: 'modal' }} />
          <Stack.Screen name="essen-suche" options={{ headerShown: false, presentation: 'modal' }} />
          <Stack.Screen name="essen-menge" options={{ headerShown: false, presentation: 'modal' }} />
          <Stack.Screen name="essen-scan" options={{ headerShown: false, presentation: 'fullScreenModal' }} />
          <Stack.Screen name="essen-schnell" options={{ headerShown: false, presentation: 'modal' }} />
          <Stack.Screen
            name="gewicht-verlauf"
            options={{ ...pushedHeader, headerTintColor: areas.progress.color, title: 'Messungen', headerBackTitle: 'Zurück' }}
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
            options={{ ...pushedHeader, headerTintColor: areas.training.color, title: '', headerBackTitle: 'Zurück' }}
          />
          <Stack.Screen
            name="verlauf/[id]"
            options={{ ...pushedHeader, headerTintColor: areas.training.color, title: 'Training', headerBackTitle: 'Zurück' }}
          />
        </Stack>
      </SQLiteProvider>
    </ThemeProvider>
  );
}
