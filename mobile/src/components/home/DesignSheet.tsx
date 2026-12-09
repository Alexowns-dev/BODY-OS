import { Pressable, StyleSheet, View } from 'react-native';

import { Icon, Segmented, Sheet, Text } from '@/components/ui';
import {
  closeDesignSheet,
  DESIGN_LABEL,
  DESIGNS,
  PREVIEW_LABEL,
  replayHomeDesign,
  setHomeDesign,
  setPreviewMode,
  useHomeDesign,
  type PreviewMode,
} from '@/features/home-design';
import { haptic } from '@/lib/haptics';
import { colors, space } from '@/theme/tokens';

const MODES: PreviewMode[] = ['today', 'full', 'over'];

/**
 * Design-Auswahl für den oberen Bereich – liegt unten auf „Heute“, damit man dahinter live sieht,
 * was sich ändert. Geöffnet wird sie aus dem Profil.
 */
export function DesignSheet() {
  const { design, preview, sheet } = useHomeDesign();
  return (
    <Sheet visible={sheet} onClose={closeDesignSheet} title="Design" dim={0.2} cancelLabel="Fertig">
      {/* Kompakt, damit oben auf „Heute“ möglichst viel live sichtbar bleibt. */}
      <View style={styles.chips}>
        {DESIGNS.map((d) => {
          const on = d === design;
          return (
            <Pressable
              key={d}
              accessibilityRole="button"
              accessibilityState={{ selected: on }}
              onPress={() => {
                haptic.tick();
                setHomeDesign(d);
              }}
              style={({ pressed }) => [styles.chip, on && styles.chipOn, pressed && !on && { opacity: 0.7 }]}>
              <Text variant="caption" style={[styles.chipText, on && styles.chipTextOn]}>
                {DESIGN_LABEL[d]}
              </Text>
            </Pressable>
          );
        })}
      </View>
      <Text variant="overline" tone="muted" style={styles.label}>
        Stand
      </Text>
      <View style={styles.stand}>
        <View style={styles.segment}>
          <Segmented
            options={MODES.map((m) => ({ value: m, label: PREVIEW_LABEL[m] }))}
            value={preview}
            onChange={setPreviewMode}
            color={colors.text}
            accessibilityLabel="Stand"
          />
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Animation neu starten"
          hitSlop={6}
          onPress={() => {
            haptic.select();
            replayHomeDesign();
          }}
          style={({ pressed }) => [styles.replay, pressed && { opacity: 0.7 }]}>
          <Icon name="restore" size={17} color={colors.text} />
        </Pressable>
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  label: { marginTop: space.xs },
  stand: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  segment: { flex: 1 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: {
    height: 34,
    paddingHorizontal: 14,
    borderRadius: 17,
    backgroundColor: colors.surface2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chipOn: { backgroundColor: colors.text },
  chipText: { fontSize: 13, fontWeight: '600', color: colors.textMuted },
  chipTextOn: { color: colors.bg },
  replay: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: colors.surface2,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
