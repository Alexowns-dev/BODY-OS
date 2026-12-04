import { router } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { Icon, ModalHeader, Text } from '@/components/ui';
import { useDb } from '@/db';
import { getProfile } from '@/db/profile';
import { GOALS, recommendPlans, type LibraryPlan } from '@/domain/plan';
import { haptic } from '@/lib/haptics';
import { useLoad } from '@/lib/use-load';
import { areas, colors, radius, space } from '@/theme/tokens';

/** Plan wählen: eigene Planung oder eine durchdachte Vorlage – beides danach frei anpassbar. */
export default function PlanLibrary() {
  const db = useDb();
  const { data: profile } = useLoad(() => getProfile(db));
  const plans = recommendPlans(profile?.trainingDays ?? null);
  const best = plans[0];

  return (
    <ScrollView style={styles.root} contentContainerStyle={styles.content}>
      <ModalHeader title="Trainingsplan" />

      <Pressable
        accessibilityRole="button"
        onPress={() => {
          haptic.select();
          router.push('/plan-bearbeiten');
        }}
        style={({ pressed }) => [styles.create, pressed && styles.pressed]}>
        <View style={styles.createIcon}>
          <Icon name="plus" size={18} color={colors.accent} />
        </View>
        <View style={{ flex: 1, gap: 2 }}>
          <Text variant="headline">Eigenen Plan erstellen</Text>
          <Text variant="caption" tone="muted">
            Einheiten, Übungen, Sätze und Wiederholungen selbst festlegen
          </Text>
        </View>
        <Icon name="chevron" size={13} color={colors.textFaint} />
      </Pressable>

      <Text variant="overline" tone="muted" style={styles.section}>
        Oder eine Vorlage wählen
      </Text>
      {plans.map((p) => (
        <PlanCard key={p.key} plan={p} recommended={!!profile?.trainingDays && p === best} />
      ))}
      <Text variant="caption" tone="faint" align="center" style={{ marginTop: space.sm }}>
        Jede Vorlage lässt sich nach dem Übernehmen anpassen. Später kann der Coach Änderungen vorschlagen – du bestätigst sie.
      </Text>
    </ScrollView>
  );
}

function PlanCard({ plan, recommended }: { plan: LibraryPlan; recommended: boolean }) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={() => {
        haptic.select();
        router.push({ pathname: '/plan-vorlage', params: { key: plan.key } });
      }}
      style={({ pressed }) => [styles.card, recommended && styles.recommended, pressed && styles.pressed]}>
      <View style={styles.cardHead}>
        <Text variant="headline" style={{ flex: 1 }}>
          {plan.name}
        </Text>
        {recommended ? (
          <View style={styles.pill}>
            <Text variant="caption" style={{ color: areas.training.color }}>
              Passt zu dir
            </Text>
          </View>
        ) : null}
      </View>
      <Text variant="caption" style={{ color: areas.training.color }}>
        {plan.daysPerWeek}× pro Woche · {GOALS[plan.goal]}
      </Text>
      <Text variant="callout" tone="muted">
        {plan.summary}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  content: { padding: space.lg, paddingBottom: 64, gap: space.md },
  section: { marginLeft: space.xs, marginTop: space.sm },
  create: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    padding: space.lg,
    borderRadius: radius.card,
    borderCurve: 'continuous',
    backgroundColor: colors.surface,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  createIcon: { width: 36, height: 36, borderRadius: 10, backgroundColor: colors.accentSoft, alignItems: 'center', justifyContent: 'center' },
  card: {
    gap: 6,
    paddingHorizontal: space.lg,
    paddingVertical: 14,
    borderRadius: radius.card,
    borderCurve: 'continuous',
    backgroundColor: colors.surface,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  recommended: { borderColor: areas.training.color },
  cardHead: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  pill: { paddingHorizontal: space.sm, paddingVertical: 2, borderRadius: radius.pill, backgroundColor: areas.training.soft },
  pressed: { backgroundColor: colors.surfacePressed },
});
