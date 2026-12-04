import { StyleSheet, View } from 'react-native';

import { colors, radius, space } from '@/theme/tokens';

import { Icon, type IconName } from './Icon';
import { Text } from './Text';

type Props = {
  icon: IconName;
  title: string;
  message: string;
};

/** Ehrlicher Leerzustand: zeigt, was hier erscheinen wird – ohne erfundene Beispieldaten. */
export function EmptyState({ icon, title, message }: Props) {
  return (
    <View style={styles.row}>
      <View style={styles.badge}>
        <Icon name={icon} size={20} color={colors.accent} />
      </View>
      <View style={styles.text}>
        <Text variant="headline">{title}</Text>
        <Text variant="callout" tone="muted">
          {message}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    gap: space.md,
    alignItems: 'flex-start',
  },
  badge: {
    width: 40,
    height: 40,
    borderRadius: radius.field,
    backgroundColor: colors.accentSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  text: {
    flex: 1,
    gap: 2,
  },
});
