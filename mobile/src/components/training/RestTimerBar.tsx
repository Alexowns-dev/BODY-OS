import { Pressable, StyleSheet, View } from 'react-native';
import Animated, { SlideInDown, SlideOutDown } from 'react-native-reanimated';

import { Icon, Text } from '@/components/ui';
import { formatClock } from '@/domain/training';
import { restTimer, useRestTimer } from '@/features/rest-timer';
import { haptic } from '@/lib/haptics';
import { areas, colors, motion, radius, space, touch } from '@/theme/tokens';

const enter = SlideInDown.springify().damping(motion.spring.damping).stiffness(motion.spring.stiffness);
const exit = SlideOutDown.duration(motion.normal);

/** Pausentimer-Leiste unten im Training: groß, mit Daumen bedienbar. */
export function RestTimerBar({ bottomInset }: { bottomInset: number }) {
  const { remaining, total } = useRestTimer();
  if (remaining === null) return null;
  const progress = total > 0 ? 1 - remaining / total : 1;

  return (
    <Animated.View entering={enter} exiting={exit} style={[styles.wrap, { paddingBottom: bottomInset + space.sm }]}>
      <View style={styles.bar}>
        <View style={[styles.fill, { width: `${Math.min(100, progress * 100)}%` }]} />
        <SmallButton label="−15" onPress={() => restTimer.adjust(-15)} />
        <View style={styles.center} accessibilityLiveRegion="polite">
          <Icon name="timer" size={16} color={areas.training.color} />
          <Text variant="metricSmall" accessibilityLabel={`Pause, noch ${remaining} Sekunden`}>
            {formatClock(remaining)}
          </Text>
        </View>
        <SmallButton label="+15" onPress={() => restTimer.adjust(15)} />
        <SmallButton label="Weiter" onPress={() => restTimer.stop()} accent />
      </View>
    </Animated.View>
  );
}

function SmallButton({ label, onPress, accent }: { label: string; onPress: () => void; accent?: boolean }) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={() => {
        haptic.select();
        onPress();
      }}
      style={({ pressed }) => [styles.small, accent && styles.smallAccent, pressed && { opacity: 0.7 }]}>
      <Text variant="headline" tone={accent ? 'onAccent' : 'default'}>
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  wrap: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: space.md,
  },
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    backgroundColor: colors.surface2,
    borderRadius: radius.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    padding: space.sm,
    overflow: 'hidden',
  },
  fill: {
    position: 'absolute',
    top: 0,
    left: 0,
    bottom: 0,
    backgroundColor: areas.training.soft,
  },
  center: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.xs,
  },
  small: {
    minWidth: touch.min + 8,
    height: touch.min,
    borderRadius: radius.field,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: space.sm,
    backgroundColor: colors.surface,
  },
  smallAccent: { backgroundColor: colors.accent },
});
