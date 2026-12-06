import { Stack } from 'expo-router';

import { colors } from '@/theme/tokens';

/** Einstellungen als eigener Stapel im Fenster: Unterseiten gleiten hinein, statt ein zweites Fenster darüberzulegen. */
export default function Layout() {
  return <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.bg } }} />;
}
