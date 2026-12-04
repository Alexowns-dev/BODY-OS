import { closeModal } from '@/lib/navigation';
import { StyleSheet, View } from 'react-native';

import { IconButton } from './Button';
import { Text } from './Text';

import { space } from '@/theme/tokens';

/** Kopfzeile für Sheets/Modals: Titel links, Schließen rechts. */
export function ModalHeader({ title, onClose = closeModal }: { title: string; onClose?: () => void }) {
  return (
    <View style={styles.header}>
      <Text variant="title" style={{ flex: 1 }} accessibilityRole="header">
        {title}
      </Text>
      <IconButton icon="close" label="Schließen" onPress={onClose} />
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: space.lg,
  },
});
