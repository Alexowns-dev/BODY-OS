import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { FadeInUp, FadeOutUp } from 'react-native-reanimated';

import { Icon, Text } from '@/components/ui';
import { formatKg, type PersonalRecord } from '@/domain/training';
import { haptic } from '@/lib/haptics';
import { colors, radius, space } from '@/theme/tokens';

const KIND_LABEL: Record<PersonalRecord['kind'], string> = {
  weight: 'Schwerstes Gewicht',
  e1rm: 'Stärkster Satz (e1RM)',
  reps: 'Meiste Wiederholungen',
};

/** Kurze PR-Feier oben – verschwindet nach 3,5 s von selbst. */
export function PrToast({
  records,
  topInset,
  onDone,
}: {
  records: PersonalRecord[] | null;
  topInset: number;
  onDone: () => void;
}) {
  useEffect(() => {
    if (!records) return;
    haptic.success();
    const t = setTimeout(onDone, 3500);
    return () => clearTimeout(t);
  }, [records, onDone]);

  if (!records?.length) return null;
  const first = records[0]!;

  return (
    <Animated.View
      entering={FadeInUp.duration(220)}
      exiting={FadeOutUp.duration(180)}
      style={[styles.wrap, { top: topInset + space.sm }]}
      accessibilityLiveRegion="assertive">
      <View style={styles.toast}>
        <View style={styles.icon}>
          <Icon name="trophy" size={22} color={colors.warn} />
        </View>
        <View style={{ flex: 1 }}>
          <Text variant="headline">
            Neue Bestleistung: {formatKg(first.weightKg)} kg × {first.reps}
          </Text>
          <Text variant="caption" tone="muted">
            {records.map((r) => KIND_LABEL[r.kind]).join(' · ')}
          </Text>
        </View>
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  wrap: { position: 'absolute', left: space.md, right: space.md },
  toast: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    padding: space.md,
    borderRadius: radius.card,
    backgroundColor: colors.surface2,
    borderWidth: 1,
    borderColor: colors.warn,
  },
  icon: {
    width: 40,
    height: 40,
    borderRadius: radius.field,
    backgroundColor: colors.warnSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
