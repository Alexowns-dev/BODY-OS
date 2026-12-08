import { SymbolView } from 'expo-symbols';
import type { ComponentProps } from 'react';

import { colors } from '@/theme/tokens';
import { useResolveColor } from '@/theme/use-color';

type SymbolName = ComponentProps<typeof SymbolView>['name'];

/**
 * Zentrale Icon-Liste: SF Symbols auf iOS, Material Symbols auf Android/Web.
 * Neue Icons immer hier ergänzen, damit das Erscheinungsbild einheitlich bleibt.
 */
export const icons = {
  today: { ios: 'sun.max.fill', android: 'wb_sunny', web: 'wb_sunny' },
  training: { ios: 'dumbbell.fill', android: 'fitness_center', web: 'fitness_center' },
  food: { ios: 'fork.knife', android: 'restaurant', web: 'restaurant' },
  progress: { ios: 'chart.line.uptrend.xyaxis', android: 'trending_up', web: 'trending_up' },
  coach: { ios: 'sparkles', android: 'auto_awesome', web: 'auto_awesome' },
  settings: { ios: 'person.crop.circle', android: 'account_circle', web: 'account_circle' },
  scale: { ios: 'scalemass.fill', android: 'monitor_weight', web: 'monitor_weight' },
  flame: { ios: 'flame.fill', android: 'local_fire_department', web: 'local_fire_department' },
  flag: { ios: 'flag.checkered', android: 'flag', web: 'flag' },
  close: { ios: 'xmark', android: 'close', web: 'close' },
  chevron: { ios: 'chevron.right', android: 'chevron_right', web: 'chevron_right' },
  database: { ios: 'internaldrive', android: 'storage', web: 'storage' },
  more: { ios: 'ellipsis', android: 'more_horiz', web: 'more_horiz' },
  plus: { ios: 'plus', android: 'add', web: 'add' },
  minus: { ios: 'minus', android: 'remove', web: 'remove' },
  up: { ios: 'chevron.up', android: 'keyboard_arrow_up', web: 'keyboard_arrow_up' },
  down: { ios: 'chevron.down', android: 'keyboard_arrow_down', web: 'keyboard_arrow_down' },
  moon: { ios: 'moon.zzz.fill', android: 'bedtime', web: 'bedtime' },
  rings: { ios: 'circle.circle', android: 'donut_large', web: 'donut_large' },
  plan: { ios: 'list.bullet.clipboard', android: 'assignment', web: 'assignment' },
  check: { ios: 'checkmark', android: 'check', web: 'check' },
  chevronDown: { ios: 'chevron.down', android: 'keyboard_arrow_down', web: 'keyboard_arrow_down' },
  timer: { ios: 'timer', android: 'timer', web: 'timer' },
  trophy: { ios: 'trophy.fill', android: 'emoji_events', web: 'emoji_events' },
  trash: { ios: 'trash', android: 'delete', web: 'delete' },
  search: { ios: 'magnifyingglass', android: 'search', web: 'search' },
  history: { ios: 'clock.arrow.circlepath', android: 'history', web: 'history' },
  play: { ios: 'play.fill', android: 'play_arrow', web: 'play_arrow' },
  list: { ios: 'list.bullet', android: 'list', web: 'list' },
  barcode: { ios: 'barcode.viewfinder', android: 'barcode_scanner', web: 'barcode_scanner' },
  camera: { ios: 'camera.fill', android: 'photo_camera', web: 'photo_camera' },
  star: { ios: 'star', android: 'star_outline', web: 'star_outline' },
  starFill: { ios: 'star.fill', android: 'star', web: 'star' },
  bolt: { ios: 'bolt.fill', android: 'bolt', web: 'bolt' },
  edit: { ios: 'square.and.pencil', android: 'edit', web: 'edit' },
  chevronLeft: { ios: 'chevron.left', android: 'chevron_left', web: 'chevron_left' },
  checkCircle: { ios: 'checkmark.circle.fill', android: 'check_circle', web: 'check_circle' },
  circle: { ios: 'circle', android: 'radio_button_unchecked', web: 'radio_button_unchecked' },
  copy: { ios: 'doc.on.doc', android: 'content_copy', web: 'content_copy' },
  share: { ios: 'square.and.arrow.up', android: 'ios_share', web: 'ios_share' },
  restore: { ios: 'arrow.counterclockwise', android: 'restore', web: 'restore' },
  inbox: { ios: 'tray.and.arrow.down', android: 'move_to_inbox', web: 'move_to_inbox' },
  table: { ios: 'tablecells', android: 'table_chart', web: 'table_chart' },
  bell: { ios: 'bell.fill', android: 'notifications', web: 'notifications' },
  shield: { ios: 'lock.shield', android: 'shield', web: 'shield' },
  alert: { ios: 'exclamationmark.circle', android: 'error', web: 'error' },
  breakfast: { ios: 'sunrise.fill', android: 'wb_twilight', web: 'wb_twilight' },
  lunch: { ios: 'sun.max.fill', android: 'light_mode', web: 'light_mode' },
  dinner: { ios: 'moon.stars.fill', android: 'nights_stay', web: 'nights_stay' },
  snack: { ios: 'carrot.fill', android: 'cookie', web: 'cookie' },
  send: { ios: 'arrow.up', android: 'arrow_upward', web: 'arrow_upward' },
  mic: { ios: 'mic.fill', android: 'mic', web: 'mic' },
  stop: { ios: 'stop.fill', android: 'stop', web: 'stop' },
  eye: { ios: 'eye', android: 'visibility', web: 'visibility' },
  eyeOff: { ios: 'eye.slash', android: 'visibility_off', web: 'visibility_off' },
  key: { ios: 'key.fill', android: 'key', web: 'key' },
  gauge: { ios: 'gauge.with.needle', android: 'speed', web: 'speed' },
  cpu: { ios: 'cpu', android: 'memory', web: 'memory' },
  bookmark: { ios: 'bookmark.fill', android: 'bookmark', web: 'bookmark' },
  brain: { ios: 'brain.head.profile', android: 'psychology', web: 'psychology' },
  pill: { ios: 'pills.fill', android: 'medication', web: 'medication' },
  heart: { ios: 'heart.fill', android: 'favorite', web: 'favorite' },
  steps: { ios: 'figure.walk', android: 'directions_walk', web: 'directions_walk' },
  drag: { ios: 'line.3.horizontal', android: 'drag_handle', web: 'drag_handle' },
  removeCircle: { ios: 'minus.circle.fill', android: 'remove_circle', web: 'remove_circle' },
  addCircle: { ios: 'plus.circle.fill', android: 'add_circle', web: 'add_circle' },
} as const satisfies Record<string, Exclude<SymbolName, string>>;

export type IconName = keyof typeof icons;

type Props = {
  name: IconName;
  size?: number;
  color?: string;
};

export function Icon({ name, size = 22, color = colors.text }: Props) {
  const r = useResolveColor();
  return <SymbolView name={icons[name]} size={size} tintColor={r(color)} />;
}
