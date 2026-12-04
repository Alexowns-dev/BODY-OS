import { DarkTheme, Stack, ThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { SQLiteProvider } from 'expo-sqlite';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';

import { DB_NAME, migrate } from '@/db';
import { colors } from '@/theme/tokens';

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
          <Stack.Screen
            name="einstellungen"
            options={{
              title: 'Einstellungen',
              headerLargeTitle: true,
              headerBackTitle: 'Heute',
              headerTintColor: colors.accent,
              headerTitleStyle: { color: colors.text },
              headerStyle: { backgroundColor: colors.bg },
            }}
          />
        </Stack>
      </SQLiteProvider>
    </ThemeProvider>
  );
}
