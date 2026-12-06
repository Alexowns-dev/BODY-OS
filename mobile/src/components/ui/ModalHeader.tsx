import { closeModal, usePushed } from '@/lib/navigation';
import { StyleSheet, View } from 'react-native';

import { IconButton } from './Button';
import { Text } from './Text';

import { space } from '@/theme/tokens';

/**
 * Kopfzeile für Sheets/Modals: Titel links, Schließen rechts.
 * Als Unterseite im selben Fenster (`back`): Zurück links, kein Schließen – wie in den iOS-Einstellungen.
 */
export function ModalHeader({
  title,
  onClose = closeModal,
  back,
  closable = true,
}: {
  title: string;
  onClose?: () => void;
  back?: boolean;
  /** false: kein Schließen-Knopf (z. B. Willkommen, bis das Nötigste eingetragen ist). */
  closable?: boolean;
}) {
  const pushed = usePushed();
  if (back ?? pushed) {
    return (
      <View style={[styles.header, { gap: space.sm }]}>
        <IconButton icon="chevronLeft" label="Zurück" onPress={closeModal} />
        <Text variant="title" style={{ flex: 1 }} numberOfLines={1} accessibilityRole="header">
          {title}
        </Text>
      </View>
    );
  }
  return (
    <View style={styles.header}>
      <Text variant="title" style={{ flex: 1 }} accessibilityRole="header">
        {title}
      </Text>
      {closable ? <IconButton icon="close" label="Schließen" onPress={onClose} /> : null}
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
