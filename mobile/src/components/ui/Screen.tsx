import { router } from 'expo-router';
import type { ReactNode } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { colors, space } from '@/theme/tokens';

import { IconButton } from './Button';
import { Text } from './Text';

type Props = {
  title: string;
  /** Kleine Zeile über dem Titel, z. B. das Datum. */
  eyebrow?: string;
  children: ReactNode;
  /** Profil-/Einstellungsbutton links neben dem Coach (nur auf „Heute“). */
  showSettings?: boolean;
};

/** Einheitlicher Tab-Bildschirm: großer Titel, Coach-Button oben rechts, scrollbarer Inhalt. */
export function Screen({ title, eyebrow, children, showSettings }: Props) {
  const insets = useSafeAreaInsets();

  return (
    <ScrollView
      style={styles.scroll}
      contentInsetAdjustmentBehavior="automatic"
      contentContainerStyle={[styles.content, { paddingTop: insets.top + space.sm }]}>
      <View style={styles.header}>
        <View style={styles.titleBlock}>
          {eyebrow ? (
            <Text variant="caption" tone="muted">
              {eyebrow}
            </Text>
          ) : null}
          <Text variant="largeTitle" accessibilityRole="header">
            {title}
          </Text>
        </View>
        <View style={styles.actions}>
          {showSettings ? (
            <IconButton icon="settings" label="Profil und Einstellungen" onPress={() => router.push('/einstellungen')} />
          ) : null}
          <IconButton icon="coach" label="Coach öffnen" accent onPress={() => router.push('/coach')} />
        </View>
      </View>
      <View style={styles.body}>{children}</View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  content: {
    paddingHorizontal: space.lg,
    paddingBottom: 120,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    marginBottom: space.xl,
  },
  titleBlock: {
    flex: 1,
  },
  actions: {
    flexDirection: 'row',
    gap: space.sm,
    paddingBottom: space.xs,
  },
  body: {
    gap: space.md,
  },
});
