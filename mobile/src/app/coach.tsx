import { router } from 'expo-router';
import { ScrollView, StyleSheet, View } from 'react-native';

import { EmptyState, IconButton, Text } from '@/components/ui';
import { colors, space } from '@/theme/tokens';

/** Coach als Sheet – von jedem Tab über den Button oben rechts erreichbar. */
export default function CoachSheet() {
  return (
    <ScrollView style={styles.root} contentContainerStyle={styles.content}>
      <View style={styles.header}>
        <Text variant="title">Coach</Text>
        <IconButton icon="close" label="Schließen" onPress={() => router.back()} />
      </View>
      <Text variant="body" tone="muted">
        Direkt, ehrlich, fair. Dein Coach kennt dein Training, dein Essen und deinen Gewichtstrend – und
        hakt nach, wenn du ausfällst.
      </Text>
      <View style={styles.items}>
        <EmptyState area="coach" icon="today" title="Morgen-Check-in" message="Jeden Morgen eine klare Ansage für den Tag." />
        <EmptyState area="coach" icon="progress" title="Wochenbericht" message="Sonntags: Was lief, was nicht, was jetzt zählt." />
        <EmptyState
          area="coach"
          icon="coach"
          title="Vorschläge mit Begründung"
          message="Änderungen an Plan oder Kalorien gelten erst, wenn du sie bestätigst."
        />
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.surface },
  content: { padding: space.xl, gap: space.lg },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  items: { gap: space.xl, marginTop: space.sm },
});
