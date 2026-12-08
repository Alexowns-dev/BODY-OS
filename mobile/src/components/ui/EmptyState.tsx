import { StyleSheet, View } from 'react-native';

import { areas, type Area } from '@/theme/tokens';

import { CoachMark } from './CoachMark';
import { Icon, type IconName } from './Icon';
import { EmptyMark } from './motion';
import { Text } from './Text';

type Props = {
  icon: IconName;
  /** Ohne Titel steht nur der Hinweis neben dem Symbol. */
  title?: string;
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
        <EmptyMark color={tint.color}>
          <Icon name={icon} size={20} color={tint.color} />
        </EmptyMark>
      )}
      <View style={styles.text}>
        {title ? <Text variant="headline">{title}</Text> : null}
        <Text variant="callout" tone="muted" style={styles.message}>
          {message}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    gap: 14,
    alignItems: 'center',
  },
  text: {
    flex: 1,
    gap: 3,
  },
  message: { fontSize: 14.5, lineHeight: 21 },
});
