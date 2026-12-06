import { StyleSheet, View } from 'react-native';

import { areas, radius, space, type Area } from '@/theme/tokens';

import { CoachMark } from './CoachMark';
import { Icon, type IconName } from './Icon';
import { Text } from './Text';

type Props = {
  icon: IconName;
  title: string;
  message: string;
  area?: Area;
};

/** Ehrlicher Leerzustand: zeigt, was hier erscheinen wird – ohne erfundene Beispieldaten. */
export function EmptyState({ icon, title, message, area = 'today' }: Props) {
  const tint = areas[area];
  return (
    <View style={styles.row}>
      {icon === 'coach' ? (
        <CoachMark size={40} />
      ) : (
        <View style={[styles.badge, { backgroundColor: tint.soft }]}>
          <Icon name={icon} size={20} color={tint.color} />
        </View>
      )}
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
    alignItems: 'center',
    justifyContent: 'center',
  },
  text: {
    flex: 1,
    gap: 2,
  },
});
