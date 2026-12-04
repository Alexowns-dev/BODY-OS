import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { SQLiteProvider } from 'expo-sqlite';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';

import * as Crypto from 'expo-crypto';

import { DB_NAME, migrate } from '@/db';
import { setIdGenerator } from '@/lib/id';
import { areas, colors } from '@/theme/tokens';
import { getThemePref, applyThemePref } from '@/theme/theme-setting';
import { useResolveColor, useScheme } from '@/theme/use-color';

SplashScreen.preventAutoHideAsync().catch(() => {});

// Gewähltes Design (Dunkel/Hell/System) anwenden, bevor das erste Bild entsteht.
applyThemePref(getThemePref());

// Kryptografisch sichere IDs auf allen Plattformen.
setIdGenerator(Crypto.randomUUID);

function HideSplash() {
  useEffect(() => {
    SplashScreen.hideAsync().catch(() => {});
  }, []);
  return null;
}

export default function RootLayout() {
  const scheme = useScheme();
  const r = useResolveColor();
  const base = scheme === 'light' ? DefaultTheme : DarkTheme;
  const navTheme = {
    ...base,
    colors: {
      ...base.colors,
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
    <ThemeProvider value={navTheme}>
      <StatusBar style="auto" />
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
      </SQLiteProvider>
    </ThemeProvider>
  );
}
