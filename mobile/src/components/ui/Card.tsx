import { useId, type ReactNode } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import Svg, { Defs, LinearGradient, RadialGradient, Rect, Stop } from 'react-native-svg';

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
  /** Akzentfarbe der Kachel: Symbol, Überschrift und Schimmer oben rechts. */
  area?: Area;
  /** Macht die ganze Karte antippbar (progressive Offenlegung: Details erst auf Wunsch). */
  onPress?: () => void;
  /** Langes Drücken, z. B. „Heute“ anpassen. */
  onLongPress?: () => void;
  /** Hauptkachel einer Seite: kräftigerer Schimmer der Akzentfarbe. */
  glow?: boolean;
  /** Rechts in der Kopfzeile statt des Pfeils, z. B. ein kleiner Wert. */
  right?: ReactNode;
  /** Halbe Kachel (zwei nebeneinander): etwas weniger Innenabstand, Inhalt füllt die Höhe. */
  half?: boolean;
  /** Eigener Hintergrund-Verlauf (z. B. Coach), sonst der Standard. */
  surface?: { from: string; to: string; angle?: number };
  /** Liegt über der Fläche, unter dem Inhalt – z. B. ein Lichtrand. */
  decor?: ReactNode;
  /** Knöpfe in einer antippbaren Karte: für VoiceOver als Aktionen der Karte erreichbar. */
  actions?: { label: string; onPress: () => void }[];
  style?: StyleProp<ViewStyle>;
};

export function Card({ children, label, icon, area, onPress, onLongPress, glow, right, half, surface, decor, actions, style }: Props) {
  const tint = area ? areas[area] : null;
  const content = (
    <>
      <CardSurface accent={tint?.color} strong={glow} surface={surface} />
      {decor}
      {label ? (
        <View style={[styles.header, half && styles.headerHalf]}>
          {icon === 'coach' ? (
            <CoachMark size={24} />
          ) : icon ? (
            <View style={[styles.badge, { backgroundColor: tint?.soft ?? colors.surface2 }]}>
              <Icon name={icon} size={15} color={tint?.color ?? colors.textMuted} />
            </View>
          ) : null}
          <Text variant="overline" numberOfLines={1} style={[styles.label, { color: tint?.color ?? colors.textMuted }]}>
            {label}
          </Text>
          {right ?? (onPress ? <Icon name="chevron" size={13} color={colors.textFaint} /> : null)}
        </View>
      ) : null}
      {children}
    </>
  );
  const cardStyle = [styles.card, half && styles.half, style];

  if (!onPress && !onLongPress) return <View style={cardStyle}>{content}</View>;

  return (
    <PressableScale
      accessibilityRole={onPress ? 'button' : undefined}
      // Nur langes Drücken: Die Karte selbst bleibt für VoiceOver unsichtbar, damit Knöpfe darin erreichbar bleiben.
      accessible={onPress ? undefined : false}
      accessibilityActions={
        onPress
          ? [
              ...(actions ?? []).map((a, i) => ({ name: `a${i}`, label: a.label })),
              ...(onLongPress ? [{ name: 'longpress', label: 'Karten anpassen' }] : []),
            ]
          : undefined
      }
      onAccessibilityAction={(e) => {
        const name = e.nativeEvent.actionName;
        if (name === 'longpress') onLongPress?.();
        else if (name.startsWith('a')) actions?.[Number(name.slice(1))]?.onPress();
      }}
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
      style={cardStyle}>
      {content}
    </PressableScale>
  );
}

/**
 * Fläche einer Kachel: Verlauf von oben nach unten und ein Hauch der Akzentfarbe oben rechts.
 * Liegt hinter dem Inhalt, fängt keine Berührungen ab und folgt den runden Ecken des Elternelements.
 */
export function CardSurface({
  accent,
  strong,
  surface,
  radius: r = radius.card,
}: {
  accent?: string;
  strong?: boolean;
  surface?: { from: string; to: string; angle?: number };
  radius?: number;
}) {
  // Eindeutige IDs – im Browser teilen sich alle SVGs einen Namensraum.
  const id = `card-${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  const from = surface?.from ?? colors.cardTop;
  const to = surface?.to ?? colors.cardBottom;
  // Winkel wie in CSS (180° = von oben nach unten).
  const a = (((surface?.angle ?? 180) - 90) * Math.PI) / 180;
  const dx = Math.cos(a) / 2;
  const dy = Math.sin(a) / 2;
  return (
    <View style={[StyleSheet.absoluteFill, { borderRadius: r, overflow: 'hidden' }]} pointerEvents="none">
      <Svg width="100%" height="100%">
        <Defs>
          <LinearGradient id={`${id}-bg`} x1={0.5 - dx} y1={0.5 - dy} x2={0.5 + dx} y2={0.5 + dy}>
            <Stop offset="0" stopColor={from} />
            <Stop offset={surface ? 0.62 : 1} stopColor={to} />
          </LinearGradient>
          {accent ? (
            <RadialGradient id={`${id}-ac`} cx="100%" cy="0%" fx="100%" fy="0%" rx={strong ? '80%' : '70%'} ry={strong ? '110%' : '90%'}>
              <Stop offset="0" stopColor={accent} stopOpacity={strong ? 0.16 : 0.07} />
              <Stop offset={strong ? 0.62 : 0.6} stopColor={accent} stopOpacity={0} />
            </RadialGradient>
          ) : null}
        </Defs>
        <Rect width="100%" height="100%" fill={`url(#${id}-bg)`} />
        {accent ? <Rect width="100%" height="100%" fill={`url(#${id}-ac)`} /> : null}
      </Svg>
      <View style={[StyleSheet.absoluteFill, styles.border, { borderRadius: r }]} />
    </View>
  );
}

/** Zwei halbe Kacheln nebeneinander, gleich hoch. */
export function HalfRow({ children }: { children: ReactNode }) {
  return <View style={styles.halfRow}>{children}</View>;
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.cardBottom,
    borderRadius: radius.card,
    borderCurve: 'continuous',
    padding: space.lg,
    gap: 6,
  },
  half: { flex: 1, padding: 14 },
  border: { borderWidth: 1, borderColor: colors.cardBorder },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    marginBottom: 6,
  },
  headerHalf: { marginBottom: 8 },
  badge: {
    width: 24,
    height: 24,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  label: {
    flex: 1,
    fontSize: 11,
    letterSpacing: 1.1,
  },
  halfRow: { flexDirection: 'row', gap: 10, alignItems: 'stretch' },
});
