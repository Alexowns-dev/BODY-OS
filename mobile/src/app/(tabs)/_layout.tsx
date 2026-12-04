import { NativeTabs } from 'expo-router/native-tabs';

import { icons } from '@/components/ui/Icon';
import { colors } from '@/theme/tokens';
import { useResolveColor } from '@/theme/use-color';

/** Native iOS-Tableiste. Web-Vorschau: siehe _layout.web.tsx. */
export default function TabsLayout() {
  const r = useResolveColor();
  return (
    <NativeTabs tintColor={r(colors.accent)} labelStyle={{ color: r(colors.textMuted) }}>
      <NativeTabs.Trigger name="index">
        <NativeTabs.Trigger.Label>Heute</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf={icons.today.ios} md={icons.today.android} />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="training">
        <NativeTabs.Trigger.Label>Training</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf={icons.training.ios} md={icons.training.android} />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="essen">
        <NativeTabs.Trigger.Label>Essen</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf={icons.food.ios} md={icons.food.android} />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="fortschritt">
        <NativeTabs.Trigger.Label>Fortschritt</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf={icons.progress.ios} md={icons.progress.android} />
      </NativeTabs.Trigger>
    </NativeTabs>
  );
}
