import { usePathname } from 'expo-router';
import { NativeTabs } from 'expo-router/native-tabs';

import { icons } from '@/components/ui/Icon';
import { areas, colors } from '@/theme/tokens';
import { useResolveColor } from '@/theme/use-color';

/** Der aktive Tab leuchtet in der Farbe seines Bereichs – passend zum Schimmer oben auf der Seite. */
function tabTint(pathname: string): string {
  if (pathname.startsWith('/training')) return areas.training.color;
  if (pathname.startsWith('/essen')) return areas.food.color;
  if (pathname.startsWith('/fortschritt')) return areas.progress.color;
  return colors.accent;
}

/** Native iOS-Tableiste. Web-Vorschau: siehe _layout.web.tsx. */
export default function TabsLayout() {
  const r = useResolveColor();
  const pathname = usePathname();
  return (
    <NativeTabs tintColor={r(tabTint(pathname))} labelStyle={{ color: r(colors.textMuted) }}>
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
