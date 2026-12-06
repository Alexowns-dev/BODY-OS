import { useId, type ReactNode } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import Svg, { Defs, RadialGradient, Rect, Stop } from 'react-native-svg';

import { haptic } from '@/lib/haptics';
import { areas, colors, radius, space, type Area } from '@/theme/tokens';

import { CoachMark } from './CoachMark';
import { Icon, type IconName } from './Icon';
import { PressableScale } from './PressableScale';
import { Text } from './Text';

type Props = {
  children: ReactNode;
  /** Kleine Überschrift oben links, z. B. „Training“. */
  label?: string;
  icon?: IconName;
  /** Bereichsfarbe für Symbol und Überschrift (Wiedererkennung). */
  area?: Area;
  /** Macht die ganze Karte antippbar (progressive Offenlegung: Details erst auf Wunsch). */
  onPress?: () => void;
  /** Langes Drücken, z. B. „Heute“ anpassen. */
  onLongPress?: () => void;
  /** Hauch der Bereichsfarbe oben rechts – nur für besondere Karten (z. B. Coach). */
  glow?: boolean;
  style?: StyleProp<ViewStyle>;
};

export function Card({ children, label, icon, area, onPress, onLongPress, glow, style }: Props) {
  const tint = area ? areas[area] : null;
  const content = (
    <>
      {glow && tint ? <CornerGlow color={tint.color} /> : null}
      {label ? (
        <View style={styles.header}>
          {icon === 'coach' ? (
            <CoachMark size={22} />
          ) : icon ? (
            <View style={[styles.badge, { backgroundColor: tint?.soft ?? colors.surface2 }]}>
              <Icon name={icon} size={13} color={tint?.color ?? colors.textMuted} />
            </View>
          ) : null}
          <Text variant="overline" style={[styles.label, { color: tint?.color ?? colors.textMuted }]}>
            {label}
          </Text>
          {onPress ? <Icon name="chevron" size={13} color={colors.textFaint} /> : null}
        </View>
      ) : null}
      {children}
    </>
  );

  if (!onPress && !onLongPress) return <View style={[styles.card, glow && styles.clip, style]}>{content}</View>;

  return (
    <PressableScale
      accessibilityRole={onPress ? 'button' : undefined}
      // Nur langes Drücken: Die Karte selbst bleibt für VoiceOver unsichtbar, damit Knöpfe darin erreichbar bleiben.
      accessible={onPress ? undefined : false}
      accessibilityActions={onPress && onLongPress ? [{ name: 'longpress', label: 'Karten anpassen' }] : undefined}
      onAccessibilityAction={
        onLongPress
          ? (e) => {
              if (e.nativeEvent.actionName === 'longpress') onLongPress();
            }
          : undefined
      }
      onPress={
        onPress
          ? () => {
              haptic.select();
              onPress();
            }
          : undefined
      }
      onLongPress={onLongPress}
      delayLongPress={450}
      // Nur zum langen Drücken: kaum sichtbares Nachgeben statt Antipp-Gefühl.
      scaleTo={onPress ? undefined : 0.99}
      style={[styles.card, glow && styles.clip, style]}
      pressedStyle={onPress ? styles.pressed : undefined}>
      {content}
    </PressableScale>
  );
}

/** Weicher Farbschein in der Ecke – liegt hinter dem Inhalt und fängt keine Berührungen ab. */
function CornerGlow({ color }: { color: string }) {
  // Eindeutige ID – im Browser teilen sich alle SVGs einen Namensraum.
  const id = `card-glow-${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  return (
    <View style={styles.glow} pointerEvents="none">
      <Svg width="100%" height="100%">
        <Defs>
          <RadialGradient id={id} cx="50%" cy="50%" r="50%">
            <Stop offset="0" stopColor={color} stopOpacity={0.16} />
            <Stop offset="1" stopColor={color} stopOpacity={0} />
          </RadialGradient>
        </Defs>
        <Rect width="100%" height="100%" fill={`url(#${id})`} />
      </Svg>
    </View>
  );
}

const styles = StyleSheet.create({
  clip: { overflow: 'hidden' },
  glow: { position: 'absolute', top: -70, right: -50, width: 200, height: 160 },
  card: {
    // Dezentes Glas wie im Training-Tab: der Hintergrund-Schein scheint leicht durch.
    backgroundColor: colors.glass,
    borderRadius: radius.card,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.glassBorder,
    borderTopColor: colors.glassEdge,
    paddingHorizontal: space.lg,
    paddingVertical: 14,
    gap: 6,
  },
  pressed: {
    backgroundColor: colors.glassPressed,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    marginBottom: 2,
  },
  badge: {
    width: 22,
    height: 22,
    borderRadius: 6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  label: {
    flex: 1,
  },
});
