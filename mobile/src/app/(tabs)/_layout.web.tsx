import {
  TabList,
  TabSlot,
  TabTrigger,
  Tabs,
  type TabListProps,
  type TabTriggerSlotProps,
} from 'expo-router/ui';
import { Pressable, StyleSheet, View } from 'react-native';

import { Icon, type IconName } from '@/components/ui/Icon';
import { Text } from '@/components/ui/Text';
import { areas, colors, radius, space, type Area } from '@/theme/tokens';

/**
 * Nur für die Browser-Vorschau während der Entwicklung: imitiert die iOS-Tableiste.
 * Auf dem iPhone wird _layout.tsx (NativeTabs) verwendet.
 */
export default function TabsLayoutWeb() {
  return (
    <Tabs style={styles.root}>
      <TabSlot style={styles.slot} />
      <TabList asChild>
        <Bar>
          <TabTrigger name="index" href="/" asChild>
            <TabButton icon="today" label="Heute" area="today" />
          </TabTrigger>
          <TabTrigger name="training" href="/training" asChild>
            <TabButton icon="training" label="Training" area="training" />
          </TabTrigger>
          <TabTrigger name="essen" href="/essen" asChild>
            <TabButton icon="food" label="Essen" area="food" />
          </TabTrigger>
          <TabTrigger name="fortschritt" href="/fortschritt" asChild>
            <TabButton icon="progress" label="Fortschritt" area="progress" />
          </TabTrigger>
        </Bar>
      </TabList>
    </Tabs>
  );
}

function Bar(props: TabListProps) {
  return <View {...props} style={styles.bar} />;
}

function TabButton({
  isFocused,
  icon,
  label,
  area,
  // Der Slot-Ref ist für eine View typisiert, nicht für Pressable – wird hier nicht gebraucht.
  ref: _ref,
  ...props
}: TabTriggerSlotProps & { icon: IconName; label: string; area: Area }) {
  // Wie auf dem iPhone: der aktive Tab in der Farbe seines Bereichs.
  const color = isFocused ? areas[area].color : colors.textMuted;
  return (
    <Pressable {...props} style={[styles.button, isFocused && { backgroundColor: areas[area].soft }]}>
      <View style={isFocused && styles.iconOn}>
        <Icon name={icon} size={22} color={color} />
      </View>
      <Text variant="caption" style={{ color, fontWeight: '600' }}>
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  slot: { flex: 1 },
  bar: {
    position: 'absolute',
    left: 14,
    right: 14,
    bottom: space.md,
    flexDirection: 'row',
    backgroundColor: colors.tabBar,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 5,
    // Wie die iOS-Leiste: Inhalt dahinter verschwimmt.
    backdropFilter: 'blur(26px) saturate(1.5)',
  },
  button: {
    flex: 1,
    alignItems: 'center',
    gap: 2,
    paddingVertical: 7,
    borderRadius: radius.pill,
  },
  iconOn: { transform: [{ translateY: -1 }, { scale: 1.1 }] },
});
