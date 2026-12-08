import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useId } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import Animated, {
  Easing,
  ZoomIn,
  useAnimatedProps,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import Svg, { Circle, Defs, LinearGradient, Stop } from 'react-native-svg';

import { Icon } from '@/components/ui/Icon';
import { withAlpha } from '@/theme/tokens';
import { useResolveColor } from '@/theme/use-color';

const AnimatedCircle = Animated.createAnimatedComponent(Circle);

// Im Browser (Vorschau) laufen animierte SVG-Eigenschaften nicht zuverlässig → dort statisch.
const ANIMATE = Platform.OS !== 'web';

/** Funken beim Erreichen: so viele, so weit (in Strichbreiten). */
const SPARKS = 8;
const SPARK_REACH = 1.9;
/** Aufzeichnen: Gesamtdauer und Versatz je Ring (Anteil der Dauer) – außen zuerst, innen folgt. */
const DRAW_MS = 1500;
const STAGGER = 0.09;
/** Mehr als zwei Runden zeichnen wir nicht – darüber sähe es ohnehin gleich aus. */
const MAX_LAPS = 2;

export type Ring = {
  /** 1 = Ziel. Über 1 läuft der Ring als zweite Runde weiter (wie bei Apple). */
  progress: number;
  color: string;
  /** Unausgefüllter Teil – ohne Angabe ein Hauch der Ringfarbe. */
  track?: string;
  /** Ziel heute erreicht – der Ring leuchtet einmal kurz auf, ein Lichtstreif läuft herum, Funken sprühen. */
  celebrate?: boolean;
  /** Ziel erreicht (nicht „drüber“): der Ring trägt einen ruhig atmenden Schein, solange er voll ist. */
  done?: boolean;
};

/** Hellt eine Hex-Farbe Richtung Weiß auf – für den Verlauf im Ring. Andere Formate bleiben, wie sie sind. */
function lighten(color: string, amount: number): string {
  const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(color);
  if (!m) return color;
  const mix = (h: string) => Math.round(parseInt(h, 16) + (255 - parseInt(h, 16)) * amount);
  return `#${[m[1], m[2], m[3]].map((h) => mix(h).toString(16).padStart(2, '0')).join('')}`;
}

/** Weich auslaufend mit einem Hauch Nachfedern – der Ring schießt minimal übers Ziel und setzt sich. */
function easeOutBack(x: number): number {
  'worklet';
  const c1 = 1.1;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
}

/**
 * Gezeichneter Stand eines Rings aus den geteilten Werten: eigener Start (Versatz je Ring), weiche Kurve
 * mit Nachfedern, Easter Egg (`max` schiebt nicht volle Ringe kurz auf voll). lt = eigener Zeichenfortschritt 0…1.
 */
function drawn(t: number, max: number, prog: number, index: number, span: number) {
  'worklet';
  const lt = Math.max(0, Math.min(1, (t - index * STAGGER) / span));
  const shown = prog < 1 ? prog + (1 - prog) * max : prog;
  return { lt, total: shown * (lt >= 1 ? 1 : easeOutBack(lt)) };
}

/** Schatten vor der Spitze der Überrunde. */
function shadowAt(over: number, cx: number, radius: number, stroke: number, lead: number, scale: number, alpha: number) {
  'worklet';
  const a = 2 * Math.PI * over + lead;
  return { cx: cx + Math.cos(a) * radius, cy: cx + Math.sin(a) * radius, r: (stroke / 2) * scale, opacity: over > 0.02 ? alpha : 0 };
}

/** Kometenkopf an der aktuellen Spitze – leuchtet nur während des Aufzeichnens. */
function headAt(d: { lt: number; total: number }, cx: number, radius: number, stroke: number, scale: number, alpha: number) {
  'worklet';
  const a = 2 * Math.PI * Math.min(d.total, MAX_LAPS);
  return { cx: cx + Math.cos(a) * radius, cy: cx + Math.sin(a) * radius, r: stroke * scale, opacity: d.total > 0.03 ? Math.sin(Math.PI * d.lt) * alpha : 0 };
}

/** Wie weit der Ring gerade gezeichnet ist: gesamt, erste Runde, Überrunde (je 0…1). */
function arcState(total: number) {
  'worklet';
  const base = Math.max(0, Math.min(1, total));
  const over = Math.max(0, Math.min(1, total - 1));
  return { base, over };
}

/**
 * Konzentrische Fortschrittsringe (außen → innen). Beim Öffnen zeichnen sie sich
 * nacheinander auf, ein heller Kometenkopf führt die Spitze, am Ende federn sie
 * leicht nach. Über dem Ziel läuft der Ring als zweite Runde weiter – mit einem
 * Schatten an der Spitze, damit man die Überrunde klar sieht. Volle Ringe glühen
 * leise, sind alle voll, erscheint in der Mitte ein Haken.
 */
export function Rings({
  rings,
  size = 132,
  stroke = 13,
  gap = 4,
  boost = 0,
}: {
  rings: Ring[];
  size?: number;
  stroke?: number;
  gap?: number;
  /** Erhöhen = kleines Easter Egg: alle Ringe fahren kurz auf voll und wieder zurück. */
  boost?: number;
}) {
  const id = useId().replace(/[^a-zA-Z0-9]/g, '');
  const reduced = useReducedMotion();
  const still = reduced || !ANIMATE;
  const t = useSharedValue(still ? 1 : 0);
  const max = useSharedValue(0);
  const glow = useSharedValue(0);
  const burst = useSharedValue(0);
  const sweep = useSharedValue(0);
  const breathe = useSharedValue(0);

  useEffect(() => {
    if (boost === 0 || still) return;
    max.set(
      withSequence(
        withTiming(1, { duration: 420, easing: Easing.out(Easing.cubic) }),
        withDelay(220, withTiming(0, { duration: 650, easing: Easing.inOut(Easing.cubic) })),
      ),
    );
    // Volle Ringe bekommen beim Antippen zusätzlich den Lichtstreif.
    sweep.set(0);
    sweep.set(withDelay(300, withTiming(1, { duration: 1000, easing: Easing.inOut(Easing.cubic) })));
  }, [boost, still, max, sweep]);

  // Erreicht: kurz aufleuchten, Lichtstreif einmal herum, Funken sprühen – erst, wenn der Ring fertig gezeichnet ist.
  const celebrating = rings.some((r) => r.celebrate);
  useEffect(() => {
    if (!celebrating || still) return;
    glow.set(withDelay(DRAW_MS, withSequence(withTiming(1, { duration: 360 }), withTiming(0, { duration: 900 }))));
    burst.set(0);
    burst.set(withDelay(DRAW_MS, withTiming(1, { duration: 900, easing: Easing.out(Easing.cubic) })));
  }, [celebrating, still, glow, burst]);

  // Voll: Schein atmet ruhig (ca. 5 s pro Atemzug) – lebendig, aber nicht zappelig.
  const anyDone = rings.some((r) => r.done);
  useEffect(() => {
    if (!anyDone || still) {
      breathe.set(0);
      return;
    }
    breathe.set(withRepeat(withTiming(1, { duration: 2600, easing: Easing.inOut(Easing.sin) }), -1, true));
  }, [anyDone, still, breathe]);

  useFocusEffect(
    useCallback(() => {
      if (still) return;
      // Linear – die Kurve (mit Versatz je Ring) rechnet jeder Ring selbst.
      t.set(0);
      t.set(withDelay(100, withTiming(1, { duration: DRAW_MS, easing: Easing.linear })));
      // Nach dem Aufzeichnen gleitet über volle Ringe ein Lichtstreif.
      sweep.set(0);
      sweep.set(withDelay(DRAW_MS + 150, withTiming(1, { duration: 1100, easing: Easing.inOut(Easing.cubic) })));
    }, [still, t, sweep]),
  );

  const allDone = rings.length > 0 && rings.every((r) => r.done);
  const hole = size - 2 * rings.length * (stroke + gap);
  const check = Math.round(Math.min(hole * 0.62, 44));

  return (
    <View style={{ width: size, height: size }}>
      <Svg width={size} height={size} style={{ transform: [{ rotate: '-90deg' }] }}>
        <Defs>
          {rings.map((r, i) => (
            <LinearGradient key={i} id={`ring-${id}-${i}`} x1="0" y1="0" x2="1" y2="1">
              <Stop offset="0" stopColor={lighten(r.color, 0.28)} />
              <Stop offset="1" stopColor={r.color} />
            </LinearGradient>
          ))}
          {/* Überrunde etwas heller – hebt sich von der ersten Runde ab, bleibt aber dieselbe Farbe. */}
          {rings.map((r, i) => (
            <LinearGradient key={`o${i}`} id={`over-${id}-${i}`} x1="1" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor={lighten(r.color, 0.5)} />
              <Stop offset="1" stopColor={lighten(r.color, 0.18)} />
            </LinearGradient>
          ))}
        </Defs>
        {/* Schein voller Ringe zuerst – liegt hinter allen Ringen und trübt die Nachbarn nicht ein. */}
        {rings.map((r, i) =>
          r.done ? <RingHalo key={`h${i}`} cx={size / 2} radius={size / 2 - stroke / 2 - i * (stroke + gap)} stroke={stroke} color={r.color} t={t} breathe={breathe} /> : null,
        )}
        {rings.map((r, i) => {
          const radius = size / 2 - stroke / 2 - i * (stroke + gap);
          return (
            <RingArc
              key={i}
              index={i}
              count={rings.length}
              cx={size / 2}
              radius={radius}
              stroke={stroke}
              ring={r}
              gradient={`url(#ring-${id}-${i})`}
              overGradient={`url(#over-${id}-${i})`}
              t={t}
              max={max}
              glow={glow}
              burst={burst}
              sweep={sweep}
            />
          );
        })}
      </Svg>
      {allDone && check >= 18 ? (
        <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.center]}>
          <Animated.View
            entering={still ? undefined : ZoomIn.delay(DRAW_MS + 100).springify().damping(14)}
            style={[
              styles.check,
              { width: check, height: check, borderRadius: check / 2, backgroundColor: withAlpha(rings[0].color, 0.18) },
            ]}>
            <Icon name="check" size={Math.round(check * 0.5)} color={rings[0].color} />
          </Animated.View>
        </View>
      ) : null}
    </View>
  );
}

function RingArc({
  index,
  count,
  cx,
  radius,
  stroke,
  ring: raw,
  gradient,
  overGradient,
  t,
  max,
  glow,
  burst,
  sweep,
}: {
  index: number;
  count: number;
  cx: number;
  radius: number;
  stroke: number;
  ring: Ring;
  gradient: string;
  overGradient: string;
  t: SharedValue<number>;
  max: SharedValue<number>;
  glow: SharedValue<number>;
  burst: SharedValue<number>;
  sweep: SharedValue<number>;
}) {
  const r = useResolveColor();
  const ring = { ...raw, color: r(raw.color), track: r(raw.track ?? withAlpha(raw.color, 0.15)) };
  const circumference = 2 * Math.PI * radius;
  const target = Number.isFinite(ring.progress) ? Math.max(0, Math.min(MAX_LAPS, ring.progress)) : 0;
  const hasOver = target > 1;
  // Schatten sitzt ein Stück vor der Spitze der Überrunde – wie ein Ende, das über dem Ring liegt.
  const lead = (stroke * 0.22) / radius;

  // Stand als geteilter Wert: Kommt Essen dazu, gleitet der Ring weich zum neuen Stand statt zu springen.
  const prog = useSharedValue(target);
  useEffect(() => {
    prog.set(ANIMATE ? withTiming(target, { duration: 900, easing: Easing.out(Easing.cubic) }) : target);
  }, [target, prog]);

  // Wichtig: Jede Animation liest t, max und prog selbst – nur so merkt Reanimated, wann neu gezeichnet werden muss.
  const span = 1 - STAGGER * Math.max(0, count - 1);
  const baseProps = useAnimatedProps(() => {
    const { base } = arcState(drawn(t.value, max.value, prog.value, index, span).total);
    return { strokeDashoffset: circumference * (1 - base), opacity: base > 0.001 ? 1 : 0 };
  });
  const overProps = useAnimatedProps(() => {
    const { over } = arcState(drawn(t.value, max.value, prog.value, index, span).total);
    return { strokeDashoffset: circumference * (1 - over), opacity: over > 0.001 ? 1 : 0 };
  });
  const shadowOuter = useAnimatedProps(() =>
    shadowAt(arcState(drawn(t.value, max.value, prog.value, index, span).total).over, cx, radius, stroke, lead, 1.18, 0.16),
  );
  const shadowInner = useAnimatedProps(() =>
    shadowAt(arcState(drawn(t.value, max.value, prog.value, index, span).total).over, cx, radius, stroke, lead, 1, 0.32),
  );
  // Kometenkopf: heller Punkt an der Spitze, solange der Ring sich zeichnet – danach verglimmt er.
  const headGlow = useAnimatedProps(() => headAt(drawn(t.value, max.value, prog.value, index, span), cx, radius, stroke, 0.55, 0.28));
  const headCore = useAnimatedProps(() => headAt(drawn(t.value, max.value, prog.value, index, span), cx, radius, stroke, 0.2, 0.95));

  const glowProps = useAnimatedProps(() => ({ opacity: glow.value * 0.4 }));
  // Lichtstreif: kurzes, helles Stück, das einmal im Kreis läuft und an den Enden ausblendet.
  const seg = circumference * 0.16;
  const sweepProps = useAnimatedProps(() => ({
    strokeDashoffset: seg - sweep.value * (circumference + seg),
    opacity: Math.sin(Math.PI * sweep.value) * 0.75,
  }));

  const dash = `${circumference} ${circumference}`;
  if (!ANIMATE) {
    // Vorschau im Browser: Endstand ohne Bewegung.
    const { base, over } = arcState(target);
    const a = 2 * Math.PI * over + lead;
    return (
      <>
        <Circle cx={cx} cy={cx} r={radius} stroke={ring.track} strokeWidth={stroke} fill="none" />
        <Circle cx={cx} cy={cx} r={radius} stroke={gradient} strokeWidth={stroke} fill="none" strokeLinecap="round" strokeDasharray={dash} strokeDashoffset={circumference * (1 - base)} opacity={base > 0 ? 1 : 0} />
        {hasOver ? (
          <>
            <Circle cx={cx + Math.cos(a) * radius} cy={cx + Math.sin(a) * radius} r={(stroke / 2) * 1.18} fill="#000" opacity={0.16} />
            <Circle cx={cx + Math.cos(a) * radius} cy={cx + Math.sin(a) * radius} r={stroke / 2} fill="#000" opacity={0.32} />
            <Circle cx={cx} cy={cx} r={radius} stroke={overGradient} strokeWidth={stroke} fill="none" strokeLinecap="round" strokeDasharray={dash} strokeDashoffset={circumference * (1 - over)} />
          </>
        ) : null}
      </>
    );
  }

  return (
    <>
      <Circle cx={cx} cy={cx} r={radius} stroke={ring.track} strokeWidth={stroke} fill="none" />
      {raw.celebrate ? (
        <AnimatedCircle cx={cx} cy={cx} r={radius} stroke={ring.color} strokeWidth={stroke * 1.9} fill="none" animatedProps={glowProps} />
      ) : null}
      <AnimatedCircle cx={cx} cy={cx} r={radius} stroke={gradient} strokeWidth={stroke} fill="none" strokeLinecap="round" strokeDasharray={dash} animatedProps={baseProps} />
      {/* Überrunde immer da (unsichtbar, solange nicht drüber) – so wächst sie beim Eintragen weich hinein. */}
      <AnimatedCircle fill="#000" animatedProps={shadowOuter} />
      <AnimatedCircle fill="#000" animatedProps={shadowInner} />
      <AnimatedCircle cx={cx} cy={cx} r={radius} stroke={overGradient} strokeWidth={stroke} fill="none" strokeLinecap="round" strokeDasharray={dash} animatedProps={overProps} />
      {raw.done ? (
        <AnimatedCircle
          cx={cx}
          cy={cx}
          r={radius}
          stroke="#FFFFFF"
          strokeWidth={stroke * 0.42}
          strokeLinecap="round"
          fill="none"
          strokeDasharray={`${seg} ${circumference + seg}`}
          animatedProps={sweepProps}
        />
      ) : null}
      <AnimatedCircle fill={lighten(ring.color, 0.4)} animatedProps={headGlow} />
      <AnimatedCircle fill="#FFFFFF" animatedProps={headCore} />
      {raw.celebrate
        ? Array.from({ length: SPARKS }, (_, k) => (
            <Spark key={k} index={k} cx={cx} radius={radius} stroke={stroke} color={ring.color} burst={burst} />
          ))
        : null}
    </>
  );
}

/** Atmender Schein um einen vollen Ring: breiter, sehr zarter Strich. */
function RingHalo({
  cx,
  radius,
  stroke,
  color,
  t,
  breathe,
}: {
  cx: number;
  radius: number;
  stroke: number;
  color: string;
  t: SharedValue<number>;
  breathe: SharedValue<number>;
}) {
  const c = useResolveColor()(color);
  const props = useAnimatedProps(() => ({ opacity: (0.1 + breathe.value * 0.14) * t.value }));
  return ANIMATE ? (
    <AnimatedCircle cx={cx} cy={cx} r={radius} stroke={c} strokeWidth={stroke * 1.7} fill="none" animatedProps={props} />
  ) : (
    <Circle cx={cx} cy={cx} r={radius} stroke={c} strokeWidth={stroke * 1.7} fill="none" opacity={0.16} />
  );
}

/** Ein Funke: startet am Ringanfang (oben), fliegt nach außen und verglimmt. */
function Spark({
  index,
  cx,
  radius,
  stroke,
  color,
  burst,
}: {
  index: number;
  cx: number;
  radius: number;
  stroke: number;
  color: string;
  burst: SharedValue<number>;
}) {
  // Das SVG ist um −90° gedreht: Winkel 0 liegt oben, wo der Ring beginnt und endet.
  const angle = (index / SPARKS) * 2 * Math.PI;
  const reach = stroke * SPARK_REACH;
  const props = useAnimatedProps(() => {
    const p = burst.value;
    return {
      cx: cx + radius + Math.cos(angle) * reach * p,
      cy: cx + Math.sin(angle) * reach * p,
      r: (stroke * 0.16) * (1 - p * 0.6),
      opacity: p > 0 && p < 1 ? 1 - p : 0,
    };
  });
  return <AnimatedCircle fill={index % 2 ? '#FFFFFF' : color} animatedProps={props} />;
}

const styles = StyleSheet.create({
  center: { alignItems: 'center', justifyContent: 'center' },
  check: { alignItems: 'center', justifyContent: 'center' },
});
