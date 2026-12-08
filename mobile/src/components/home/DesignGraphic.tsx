import type { ReactNode } from 'react';
import { View } from 'react-native';
import Animated, { useAnimatedStyle } from 'react-native-reanimated';
import Svg, { Circle, Defs, G, Line, Path, RadialGradient, Rect, Stop } from 'react-native-svg';

import type { HomeDesign } from '@/features/home-design';
import { colors } from '@/theme/tokens';

import { EASE, END, fade, POP, seg, timed, useClock, wave } from './design-clock';

/**
 * Grafik links im oberen Bereich von „Heute“ – sieben Designs neben dem Original (das bleibt `Rings`).
 * Gezeichnet in einem 140 × 140-Raster wie in der Referenz und auf die Ring-Größe skaliert.
 * Jeder Wert hat eine erste Runde (bis zum Ziel) und eine hellere zweite Runde, wenn es drüber geht.
 */

export type DesignItem = {
  /** 1 = Ziel, darüber zweite Runde (höchstens eine volle). */
  progress: number;
  color: string;
  /** Hellere Farbe der zweiten Runde. */
  light: string;
  /** Voll ist hier ein Erfolg (nicht bei Obergrenzen wie Kalorien) – dann Impuls und Leuchten. */
  goal: boolean;
};

/** Hellt eine Hex-Farbe Richtung Weiß auf – für die zweite Runde. Andere Formate bleiben, wie sie sind. */
export function lighten(color: string, amount: number): string {
  const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(color);
  if (!m) return color;
  const mix = (h: string) => Math.round(parseInt(h, 16) + (255 - parseInt(h, 16)) * amount);
  return `#${[m[1], m[2], m[3]].map((h) => mix(h).toString(16).padStart(2, '0')).join('')}`;
}

/**
 * Farbe für die Designs einen Hauch kräftiger: etwas mehr Sättigung, gleicher Farbton.
 * Hält die Designs so leuchtend wie die Ringe, ohne grell zu werden.
 */
export function vivid(color: string, amount = 0.14): string {
  const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(color);
  if (!m) return color;
  const rgb = [m[1], m[2], m[3]].map((h) => parseInt(h, 16));
  const grey = (rgb[0] + rgb[1] + rgb[2]) / 3;
  return `#${rgb
    .map((v) => Math.max(0, Math.min(255, Math.round(v + (v - grey) * amount))))
    .map((v) => v.toString(16).padStart(2, '0'))
    .join('')}`;
}

export function lap(p: number) {
  const v = Number.isFinite(p) ? p : 0;
  return {
    b: Math.max(0, Math.min(1, v)),
    o: Math.max(0, Math.min(1, v - 1)),
    full: v >= 0.999,
    over: v > 1.001,
  };
}

const C = 70;
const PAD = 14;
const VB = `${-PAD} ${-PAD} ${140 + 2 * PAD} ${140 + 2 * PAD}`;
const deg = (a: number) => (a * Math.PI) / 180;
const pol = (r: number, a: number): [number, number] => [C + r * Math.cos(a), C + r * Math.sin(a)];
const f1 = (n: number) => Math.round(n * 10) / 10;

const TPath = timed(Path);
const TCircle = timed(Circle);
const TLine = timed(Line);
const TRect = timed(Rect);
const TG = timed(G);

/** Radien von außen nach innen – bei drei Werten genau wie in der Referenz, bei vier etwas enger. */
function radii(n: number, outer: number, inner: number): number[] {
  const step = ((outer - inner) / 2) * (n >= 4 ? 0.8 : 1);
  return Array.from({ length: n }, (_, i) => outer - i * step);
}

/** Kreis als Pfad: beginnt oben, läuft im Uhrzeigersinn. */
function circleD(r: number): string {
  return `M${C} ${C - r} A${r} ${r} 0 1 1 ${C} ${C + r} A${r} ${r} 0 1 1 ${C} ${C - r}`;
}

/** Punkte entlang einer Kurve plus Bogenlänge – für Länge und Kopfposition (nach Strecke, nicht nach Winkel). */
function sampled(points: [number, number][]) {
  const cum = [0];
  for (let i = 1; i < points.length; i++) {
    cum.push(cum[i - 1] + Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]));
  }
  const length = cum[cum.length - 1];
  const at = (frac: number): [number, number] => {
    const target = Math.max(0, Math.min(1, frac)) * length;
    let i = 0;
    while (i < cum.length - 2 && cum[i + 1] < target) i++;
    const k = (target - cum[i]) / (cum[i + 1] - cum[i] || 1);
    return [points[i][0] + (points[i + 1][0] - points[i][0]) * k, points[i][1] + (points[i + 1][1] - points[i][1]) * k];
  };
  const d = `M${points.map((q) => `${f1(q[0])} ${f1(q[1])}`).join(' L ')}`;
  return { length, at, d };
}

/** Eine Ebene der Grafik: eigenes SVG, das sich als Ganzes drehen, skalieren oder blenden darf. */
function Layer({
  size,
  children,
  motion,
}: {
  size: number;
  children: ReactNode;
  motion?: (intro: number, loop: number) => { opacity?: number; rotate?: number; scale?: number };
}) {
  const clock = useClock();
  const s = (size * (140 + 2 * PAD)) / 140;
  const off = (-size * PAD) / 140;
  const style = useAnimatedStyle(() => {
    if (!motion) return {};
    const m = motion(clock.intro.value, clock.loop.value);
    return {
      opacity: m.opacity ?? 1,
      transform: [{ rotate: `${m.rotate ?? 0}deg` }, { scale: m.scale ?? 1 }],
    };
  });
  const still = motion && !clock.animate ? motion(END, 0) : null;
  return (
    <Animated.View
      pointerEvents="none"
      style={[
        { position: 'absolute', left: off, top: off, width: s, height: s },
        clock.animate
          ? style
          : still
            ? { opacity: still.opacity ?? 1, transform: [{ rotate: `${still.rotate ?? 0}deg` }, { scale: still.scale ?? 1 }] }
            : null,
      ]}>
      <Svg width={s} height={s} viewBox={VB}>
        {children}
      </Svg>
    </Animated.View>
  );
}

/**
 * Leuchtende Linie, die sich einzeichnet (wie `stroke-dasharray` von 0 aus). Schein = breiter, zarter Strich darunter.
 * `pulse`: voll erreicht – der Schein atmet danach leise weiter.
 */
function Lit({
  d,
  length,
  frac,
  delay,
  width,
  color,
  glowColor,
  pulse = false,
  dur = 1.9,
  transform,
}: {
  d: string;
  length: number;
  frac: number;
  delay: number;
  width: number;
  color: string;
  glowColor?: string;
  pulse?: boolean;
  dur?: number;
  transform?: string;
}) {
  if (frac <= 0) return null;
  const L = length;
  const draw = (intro: number) => {
    'worklet';
    const shown = frac * EASE(seg(intro, delay, dur));
    return { strokeDashoffset: L * (1 - shown), opacity: shown > 0.002 ? 1 : 0 };
  };
  const dash = [L, L];
  return (
    <G transform={transform}>
      <TPath d={d} fill="none" stroke={glowColor ?? color} strokeOpacity={0.28} strokeWidth={width * 2.6} strokeLinecap="round" strokeLinejoin="round" strokeDasharray={dash} f={draw} />
      {pulse ? (
        <TPath
          d={d}
          fill="none"
          stroke={glowColor ?? color}
          strokeWidth={width * 3.6}
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeDasharray={dash}
          strokeDashoffset={L * (1 - frac)}
          f={(_, loop) => {
            'worklet';
            return { opacity: 0.3 * wave(loop, 2.2, 2.4) };
          }}
        />
      ) : null}
      <TPath d={d} fill="none" stroke={color} strokeWidth={width} strokeLinecap="round" strokeLinejoin="round" strokeDasharray={dash} f={draw} />
    </G>
  );
}

/** Ring-Impuls bei „voll“: Kreis vom Zentrum, wird größer und blendet aus. */
function Burst({ r, color, delay }: { r: number; color: string; delay: number }) {
  return (
    <TCircle
      cx={C}
      cy={C}
      fill="none"
      stroke={color}
      f={(intro) => {
        'worklet';
        const k = seg(intro, delay, 1.3);
        const e = 1 - (1 - k) * (1 - k);
        return { r: r * (0.55 + 0.73 * e), strokeWidth: 3.5 - 3 * e, opacity: fade(k) };
      }}
    />
  );
}

/** Weißer Kopfpunkt am Ende der aktuellen Runde – erscheint, wenn die Linie ankommt, und pulsiert leise. */
function Head({ x, y, color, delay }: { x: number; y: number; color: string; delay: number }) {
  return (
    <>
      <TCircle
        cx={x}
        cy={y}
        fill={color}
        f={(intro, loop) => {
          'worklet';
          return { r: 8 * (1 + 0.35 * wave(loop, 2.2, 1.6)), opacity: 0.35 * seg(intro, delay, 0.6) };
        }}
      />
      <TCircle
        cx={x}
        cy={y}
        fill="#FFFFFF"
        f={(intro, loop) => {
          'worklet';
          return { r: 4.2 * (1 + 0.35 * wave(loop, 2.2, 1.6)), opacity: seg(intro, delay, 0.6) };
        }}
      />
    </>
  );
}

export function DesignGraphic({ design, items, size }: { design: Exclude<HomeDesign, 'original'>; items: DesignItem[]; size: number }) {
  const body = (() => {
    switch (design) {
      case 'skala':
        return <Skala items={items} size={size} />;
      case 'atom':
        return <Atom items={items} size={size} />;
      case 'bluete':
        return <Bluete items={items} size={size} />;
      case 'equalizer':
        return <Equalizer items={items} size={size} />;
      case 'tacho':
        return <Tacho items={items} size={size} />;
      case 'acht':
        return <Acht items={items} size={size} />;
      case 'radar':
        return <Radar items={items} size={size} />;
    }
  })();
  return <View style={{ width: size, height: size }}>{body}</View>;
}

type GraphicProps = { items: DesignItem[]; size: number };

/* ---------- Skala: feine Tick-Ringe wie eine Uhrenlünette, Herzlinie in der Mitte ---------- */

const SKALA: Record<number, [number, number, number][]> = {
  1: [[72, 57, 66]],
  2: [
    [72, 57, 66],
    [54, 41, 48],
  ],
  3: [
    [72, 57, 66],
    [54, 41, 48],
    [36, 27, 32],
  ],
  4: [
    [72, 58, 66],
    [58, 45, 51],
    [44, 33, 38],
    [30, 22, 26],
  ],
};
/** EKG-Linie in der Mitte (Länge vorab berechnet). */
const ECG_D = 'M53 70H61l3.5-8 5.5 16 3.5-11 2 3H87';
const ECG_L = 60.3;
/** So viele Striche poppen gemeinsam auf – ruhiger fürs iPhone als jeder einzeln, sieht gleich aus. */
const TICK_GROUP = 3;

function Skala({ items, size }: GraphicProps) {
  const rows = SKALA[Math.min(4, Math.max(1, items.length))];
  return (
    <Layer size={size}>
      {items.map((it, ri) => {
        const [n, r1, r2] = rows[ri];
        const q = lap(it.progress);
        let Lb = Math.round(q.b * n);
        let Lo = Math.round(q.o * n);
        if (q.b > 0 && Lb < 1) Lb = 1;
        if (q.o > 0 && Lo < 1) Lo = 1;
        const lead = q.over ? Lo - 1 : Lb - 1;
        const fx = q.full && it.goal;
        const tick = (i: number, inner: number, outer: number) => {
          const a = (i / n) * 2 * Math.PI - Math.PI / 2;
          const p1 = pol(inner, a);
          const p2 = pol(outer, a);
          return { x1: f1(p1[0]), y1: f1(p1[1]), x2: f1(p2[0]), y2: f1(p2[1]) };
        };
        const off = Array.from({ length: n - Lb }, (_, k) => Lb + k);
        const on = Array.from({ length: Lb }, (_, i) => i);
        const groups: number[][] = [];
        for (let g = 0; g < on.length; g += TICK_GROUP) groups.push(on.slice(g, g + TICK_GROUP));
        return (
          <G key={ri}>
            {off.map((i) => (
              <Line key={`o${i}`} {...tick(i, r1, r2)} stroke={it.color} strokeOpacity={0.25} strokeWidth={2.1} strokeLinecap="round" />
            ))}
            {it.progress <= 0 ? (
              // Noch nichts: der erste Strich blinkt leise – hier geht es los.
              <TLine
                {...tick(0, r1, r2)}
                stroke={it.color}
                strokeWidth={2.6}
                strokeLinecap="round"
                f={(_, loop) => {
                  'worklet';
                  return { opacity: 1 - 0.75 * wave(loop, 1.6) };
                }}
              />
            ) : null}
            {/* Gefüllte Striche: poppen nacheinander auf, danach schimmert der Ring ruhig. */}
            <TG
              f={(_, loop) => {
                'worklet';
                const ph = loop < 1.8 ? 0 : (loop - 1.8 + ri * 0.4) / 3.2;
                return { opacity: loop < 1.8 ? 1 : 0.81 + 0.19 * Math.cos(2 * Math.PI * ph) };
              }}>
              {groups.map((g, gi) => (
                <TG
                  key={gi}
                  f={(intro) => {
                    'worklet';
                    return { opacity: Math.max(0, Math.min(1, POP(seg(intro, g[0] * 0.016, 0.45)))) };
                  }}>
                  {g.map((i) => {
                    const ov = i < Lo;
                    const ld = i === lead;
                    if (ld) return null;
                    return (
                      <Line
                        key={i}
                        {...tick(i, r1 - (ov ? 1 : 0), r2 + (ov ? 2 : 0))}
                        stroke={ov ? it.light : it.color}
                        strokeWidth={ov ? 3.1 : 2.1}
                        strokeLinecap="round"
                      />
                    );
                  })}
                </TG>
              ))}
            </TG>
            {/* Voll: einmal heller Durchlauf über alle Striche. */}
            {fx ? (
              <TG
                f={(intro) => {
                  'worklet';
                  const k = seg(intro, 1.6, 0.9);
                  return { opacity: Math.sin(Math.PI * k) * 0.85 };
                }}>
                {on.map((i) => (
                  <Line key={i} {...tick(i, r1 - 1, r2 + 1)} stroke={it.light} strokeWidth={3.4} strokeLinecap="round" />
                ))}
              </TG>
            ) : null}
            {lead >= 0 && it.progress > 0 ? (
              // Führender Strich: länger, weiß leuchtend.
              <TG
                f={(intro) => {
                  'worklet';
                  return { opacity: seg(intro, lead * 0.016 + (q.over ? 0.3 : 0), 0.45) };
                }}>
                <Line {...tick(lead, r1 - 2, r2 + 3)} stroke="#FFFFFF" strokeOpacity={0.35} strokeWidth={6} strokeLinecap="round" />
                <Line {...tick(lead, r1 - 1, r2 + 3)} stroke={q.over ? it.light : it.color} strokeWidth={3.4} strokeLinecap="round" />
              </TG>
            ) : null}
            {fx ? <Burst r={r1} color={it.color} delay={1.6 + ri * 0.15} /> : null}
          </G>
        );
      })}
      <Path d={ECG_D} stroke="#FFFFFF" strokeOpacity={0.14} strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" fill="none" />
      {[{ w: 4.5, o: 0.3 }, { w: 1.9, o: 1 }].map((s) => (
        <TPath
          key={s.w}
          d={ECG_D}
          fill="none"
          stroke={colors.accent}
          strokeOpacity={s.o}
          strokeWidth={s.w}
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeDasharray={[ECG_L * 0.34, ECG_L * 0.66]}
          f={(_, loop) => {
            'worklet';
            const k = (loop % 2.6) / 2.6;
            return { strokeDashoffset: ECG_L * 0.34 - k * ECG_L };
          }}
        />
      ))}
    </Layer>
  );
}

/* ---------- Atom: drei geneigte Bahnen, leuchtender Kern, langsame Drehung ---------- */

function ellipsePoints(rx: number, ry: number): [number, number][] {
  return Array.from({ length: 241 }, (_, i) => {
    const a = (i / 240) * 2 * Math.PI;
    return [C + rx * Math.cos(a), C + ry * Math.sin(a)] as [number, number];
  });
}

function Atom({ items, size }: GraphicProps) {
  const orbit = sampled(ellipsePoints(62, 21));
  const step = 180 / Math.max(1, items.length);
  return (
    <>
      <Layer
        size={size}
        motion={(_, loop) => {
          'worklet';
          return { rotate: ((loop % 90) / 90) * 360 };
        }}>
        {items.map((it, i) => {
          const q = lap(it.progress);
          const tf = `rotate(${i * step} ${C} ${C})`;
          const d0 = i * 0.25;
          const [hx, hy] = orbit.at(q.over ? q.o : q.b);
          return (
            <G key={i}>
              <Path d={orbit.d} transform={tf} fill="none" stroke={it.color} strokeOpacity={0.31} strokeWidth={1.6} />
              <Lit d={orbit.d} length={orbit.length} frac={q.b} delay={d0} width={3.6} color={it.color} pulse={q.full && it.goal} transform={tf} />
              {q.over ? <Lit d={orbit.d} length={orbit.length} frac={Math.max(0.005, q.o)} delay={1.5 + d0} width={5} color={it.light} glowColor={it.color} transform={tf} /> : null}
              <G transform={tf}>
                <Head x={hx} y={hy} color={it.color} delay={(q.over ? 1.5 : 0) + d0 + 0.9} />
              </G>
            </G>
          );
        })}
      </Layer>
      <Layer size={size}>
        <Defs>
          <RadialGradient id="bodyos-nucleus" cx="0.35" cy="0.3" r="0.8">
            <Stop offset="0" stopColor="#FFFFFF" />
            <Stop offset="0.45" stopColor="#E86BB8" />
            <Stop offset="1" stopColor="#4B2FC9" />
          </RadialGradient>
        </Defs>
        <TCircle
          cx={C}
          cy={C}
          fill="#A06EFF"
          f={(_, loop) => {
            'worklet';
            return { r: 14 * (1 + 0.12 * wave(loop, 4)), opacity: 0.3 };
          }}
        />
        <TCircle
          cx={C}
          cy={C}
          fill="url(#bodyos-nucleus)"
          f={(_, loop) => {
            'worklet';
            return { r: 8 * (1 + 0.12 * wave(loop, 4)) };
          }}
        />
        {items.map((it, i) => (lap(it.progress).full && it.goal ? <Burst key={i} r={40} color={it.color} delay={1.6 + i * 0.15} /> : null))}
      </Layer>
    </>
  );
}

/* ---------- Blüte: Blätter, die mit dem Fortschritt wachsen und ruhig atmen ---------- */

function petal(a0: number, a1: number, r0: number, r: number): string {
  const p1 = pol(r0, a0);
  const p2 = pol(r, a0);
  const p3 = pol(r, a1);
  const p4 = pol(r0, a1);
  return `M${f1(p1[0])} ${f1(p1[1])} L${f1(p2[0])} ${f1(p2[1])} A${r} ${r} 0 0 1 ${f1(p3[0])} ${f1(p3[1])} L${f1(p4[0])} ${f1(p4[1])} A${r0} ${r0} 0 0 0 ${f1(p1[0])} ${f1(p1[1])}Z`;
}

function Bluete({ items, size }: GraphicProps) {
  const n = Math.max(1, items.length);
  const hw = deg(n >= 4 ? 40 : 50);
  const r0 = 11;
  const rm = 64;
  const angle = (i: number) => deg(-90 + (i * 360) / n);
  /** Aufblühen mit Überschwingen, danach Atmen. */
  const grow = (delay: number, breath: number) => (intro: number, loop: number) => {
    'worklet';
    const k = seg(intro, delay, 1.4);
    return { scale: (0.15 + 0.85 * POP(k)) * (1 + 0.05 * wave(loop, 5, breath)), opacity: Math.min(1, k * 3) };
  };
  return (
    <>
      <Layer size={size}>
        {items.map((it, i) => (
          <Path key={i} d={petal(angle(i) - hw, angle(i) + hw, r0, rm)} fill={it.color} fillOpacity={0.09} stroke={it.color} strokeOpacity={0.4} strokeWidth={1} />
        ))}
      </Layer>
      {items.map((it, i) => {
        const q = lap(it.progress);
        const c = angle(i);
        const r = r0 + 5 + q.b * (rm - r0 - 5);
        const d = petal(c - hw, c + hw, r0, r);
        return (
          <Layer key={i} size={size} motion={grow(i * 0.18, i * 0.6)}>
            {q.full && it.goal ? <Path d={d} fill="none" stroke={it.color} strokeOpacity={0.3} strokeWidth={9} strokeLinejoin="round" /> : null}
            <Path d={d} fill={it.color} fillOpacity={0.62} stroke={it.color} strokeWidth={2.2} strokeLinejoin="round" />
          </Layer>
        );
      })}
      {items.map((it, i) => {
        const q = lap(it.progress);
        if (!q.over) return null;
        const c = angle(i);
        const w2 = hw * 0.62;
        const d = petal(c - w2, c + w2, r0, r0 + 5 + q.o * (rm - r0 - 5));
        return (
          <Layer key={`o${i}`} size={size} motion={grow(i * 0.18 + 1.4, i * 0.6)}>
            <Path d={d} fill="none" stroke={it.color} strokeOpacity={0.35} strokeWidth={7} strokeLinejoin="round" />
            <Path d={d} fill={it.light} fillOpacity={0.8} stroke={it.light} strokeWidth={1.8} strokeLinejoin="round" />
          </Layer>
        );
      })}
      <Layer size={size}>
        {items.map((it, i) => (lap(it.progress).full && it.goal ? <Burst key={i} r={40} color={it.color} delay={1.6 + i * 0.15} /> : null))}
        <Circle cx={C} cy={C} r={2.4} fill={colors.text} />
      </Layer>
    </>
  );
}

/* ---------- Equalizer: LED-Säulen aus 16 Segmenten ---------- */

const EQ_ROWS = 16;

function Equalizer({ items, size }: GraphicProps) {
  const n = Math.max(1, items.length);
  const w = n >= 4 ? 22 : 26;
  const gap = n >= 4 ? 10 : 14;
  const x0 = (140 - (n * w + (n - 1) * gap)) / 2;
  return (
    <>
      {items.map((it, c) => {
        const q = lap(it.progress);
        let Lb = Math.round(q.b * EQ_ROWS);
        let Lo = Math.round(q.o * EQ_ROWS);
        if (it.progress > 0 && Lb < 1) Lb = 1;
        if (q.o > 0 && Lo < 1) Lo = 1;
        const x = x0 + c * (w + gap);
        const fx = q.full && it.goal;
        const top = q.over ? Lo - 1 : Lb - 1;
        return (
          <Layer
            key={c}
            size={size}
            motion={(_, loop) => {
              'worklet';
              // Ruhiges Schimmern der ganzen Säule.
              return { opacity: 1 - 0.32 * wave(loop, 2.8, 1.8 + c * 0.14) };
            }}>
            {Array.from({ length: EQ_ROWS }, (_, r) => {
              const y = 127 - r * 8;
              const on = r < Lb;
              const ov = r < Lo;
              if (!on) {
                if (it.progress <= 0 && r === 0) {
                  return (
                    <TRect
                      key={r}
                      x={x}
                      y={y}
                      width={w}
                      height={5}
                      rx={1.5}
                      fill={it.color}
                      f={(_, loop) => {
                        'worklet';
                        return { opacity: 1 - 0.75 * wave(loop, 1.6) };
                      }}
                    />
                  );
                }
                return <Rect key={r} x={x} y={y} width={w} height={5} rx={1.5} fill={it.color} fillOpacity={0.23} />;
              }
              const start = c * 0.14 + r * 0.035;
              const waveAt = 1.6 + c * 0.12 + r * 0.05;
              const peak = r === top;
              return (
                <TRect
                  key={r}
                  y={y}
                  height={5}
                  rx={1.5}
                  fill={ov ? it.light : it.color}
                  f={(intro, loop) => {
                    'worklet';
                    const k = POP(seg(intro, start, 0.4));
                    const boost = fx ? Math.sin(Math.PI * seg(intro, waveAt, 0.6)) : 0;
                    const width = w * (0.2 + 0.8 * k) * (1 + 0.2 * boost);
                    const blink = peak ? 1 - 0.6 * wave(loop, 1.2, 1.8 + start) : 1;
                    return { x: x + (w - width) / 2, width, opacity: Math.min(1, seg(intro, start, 0.12)) * blink };
                  }}
                />
              );
            })}
          </Layer>
        );
      })}
    </>
  );
}

/* ---------- Tacho: 270°-Messbögen mit Skala und Zeigern ---------- */

const A0 = 135;
const SWEEP = 270;

function Tacho({ items, size }: GraphicProps) {
  const R = radii(items.length, 58, 32);
  const ticks = Array.from({ length: 28 }, (_, i) => {
    const a = deg(A0 + (i / 27) * SWEEP);
    const major = i % 3 === 0;
    const p1 = pol(major ? 64 : 66, a);
    const p2 = pol(69, a);
    return { x1: f1(p1[0]), y1: f1(p1[1]), x2: f1(p2[0]), y2: f1(p2[1]), major };
  });
  return (
    <Layer size={size}>
      <TG
        f={(intro) => {
          'worklet';
          return { opacity: seg(intro, 0, 0.9) };
        }}>
        {ticks.map((t, i) => (
          <Line key={i} x1={t.x1} y1={t.y1} x2={t.x2} y2={t.y2} stroke="#FFFFFF" strokeOpacity={t.major ? 0.3 : 0.14} strokeWidth={t.major ? 1.4 : 1} strokeLinecap="round" />
        ))}
      </TG>
      {items.map((it, j) => {
        const r = R[j];
        const q = lap(it.progress);
        const pe = q.over ? q.o : q.b;
        const P0 = pol(r, deg(A0));
        const P1 = pol(r, deg(A0 + SWEEP));
        const d = `M${f1(P0[0])} ${f1(P0[1])} A${r} ${r} 0 1 1 ${f1(P1[0])} ${f1(P1[1])}`;
        const L = (SWEEP / 360) * 2 * Math.PI * r;
        const delay = j * 0.2;
        const needle = (inner: number, outer: number) => (intro: number, loop: number) => {
          'worklet';
          const a = ((A0 + pe * SWEEP * EASE(seg(intro, delay, 1.9)) + 2 * wave(loop, 3.4, 2.2)) * Math.PI) / 180;
          return {
            x1: C + inner * Math.cos(a),
            y1: C + inner * Math.sin(a),
            x2: C + outer * Math.cos(a),
            y2: C + outer * Math.sin(a),
          };
        };
        return (
          <G key={j}>
            <Path d={d} fill="none" stroke={it.color} strokeOpacity={0.29} strokeWidth={2.2} strokeLinecap="round" />
            <Lit d={d} length={L} frac={q.b} delay={delay} width={3.8} color={it.color} pulse={q.full && it.goal} />
            {q.over ? <Lit d={d} length={L} frac={Math.max(0.005, q.o)} delay={1.5 + delay} width={5} color={it.light} glowColor={it.color} /> : null}
            <TLine stroke={it.color} strokeOpacity={0.5} strokeWidth={5} strokeLinecap="round" f={needle(r - 5, r + 4)} />
            <TLine stroke="#FFFFFF" strokeWidth={2} strokeLinecap="round" f={needle(r - 5, r + 4)} />
            {q.full && it.goal ? <Burst r={38} color={it.color} delay={1.6 + j * 0.15} /> : null}
          </G>
        );
      })}
      <TCircle
        cx={C}
        cy={C}
        fill={colors.text}
        f={(_, loop) => {
          'worklet';
          const k = wave(loop, 2.4);
          return { r: 3 * (1 + 0.5 * k), opacity: 1 - 0.5 * k };
        }}
      />
    </Layer>
  );
}

/* ---------- Acht: ineinander liegende Schleifen mit Kometen ---------- */

const ACHT_TIMES = [7, 9, 11, 13];

function Acht({ items, size }: GraphicProps) {
  const R = radii(items.length, 60, 32);
  return (
    <Layer size={size}>
      {items.map((it, i) => {
        const curve = sampled(
          Array.from({ length: 161 }, (_, k) => {
            const a = (k / 160) * 2 * Math.PI;
            return [C + R[i] * Math.sin(a), C + R[i] * Math.sin(2 * a)] as [number, number];
          }),
        );
        const q = lap(it.progress);
        const L = curve.length;
        const T = ACHT_TIMES[i];
        const [hx, hy] = curve.at(q.over ? q.o : q.b);
        return (
          <G key={i}>
            <Path d={curve.d} fill="none" stroke={it.color} strokeOpacity={0.32} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" />
            <TPath
              d={curve.d}
              fill="none"
              stroke="#FFFFFF"
              strokeOpacity={0.55}
              strokeWidth={2}
              strokeLinecap="round"
              strokeDasharray={[L * 0.04, L * 0.96]}
              f={(_, loop) => {
                'worklet';
                return { strokeDashoffset: L * 0.04 - ((loop % T) / T) * L };
              }}
            />
            <Lit d={curve.d} length={L} frac={q.b} delay={i * 0.3} width={3.6} color={it.color} pulse={q.full && it.goal} />
            {q.over ? <Lit d={curve.d} length={L} frac={Math.max(0.005, q.o)} delay={1.5 + i * 0.3} width={5} color={it.light} glowColor={it.color} /> : null}
            <Head x={hx} y={hy} color={it.color} delay={(q.over ? 1.5 : 0) + i * 0.3 + 0.9} />
            {q.full && it.goal ? <Burst r={36} color={it.color} delay={1.6 + i * 0.15} /> : null}
          </G>
        );
      })}
    </Layer>
  );
}

/* ---------- Radar: Ringe, kreisender Strahl, Blips mit Ping ---------- */

const RADAR_TURN = 6;

function Radar({ items, size }: GraphicProps) {
  const R = radii(items.length, 62, 32);
  const sweepColor = colors.accent;
  return (
    <>
      <Layer size={size}>
        {items.map((it, i) => (
          <Circle key={i} cx={C} cy={C} r={R[i]} fill="none" stroke={it.color} strokeOpacity={0.32} strokeWidth={1.5} />
        ))}
        <Path d="M70 6V134M6 70H134" stroke="#FFFFFF" strokeOpacity={0.07} strokeWidth={1} />
      </Layer>
      <Layer
        size={size}
        motion={(_, loop) => {
          'worklet';
          return { rotate: ((loop % RADAR_TURN) / RADAR_TURN) * 360 };
        }}>
        {Array.from({ length: 13 }, (_, j) => {
          const k = 13 - j;
          return (
            <Line
              key={k}
              x1={C}
              y1={C}
              x2={C}
              y2={6}
              stroke={sweepColor}
              strokeWidth={4}
              strokeOpacity={(1 - k / 14) * 0.42}
              transform={`rotate(${f1(-k * 3.2)} ${C} ${C})`}
            />
          );
        })}
        <Line x1={C} y1={C} x2={C} y2={5} stroke="#CFFBE5" strokeWidth={1.4} strokeOpacity={0.9} />
      </Layer>
      <Layer size={size}>
        {items.map((it, i) => {
          const q = lap(it.progress);
          const pe = q.over ? q.o : q.b;
          const [hx, hy] = pol(R[i], deg(-90 + pe * 360));
          const d = circleD(R[i]);
          const L = 2 * Math.PI * R[i];
          const pd = pe * RADAR_TURN;
          return (
            <G key={i}>
              <Lit d={d} length={L} frac={q.b} delay={i * 0.25} width={3} color={it.color} pulse={q.full && it.goal} />
              {q.over ? <Lit d={d} length={L} frac={Math.max(0.005, q.o)} delay={1.5 + i * 0.25} width={4.6} color={it.light} glowColor={it.color} /> : null}
              {/* Ping genau dann, wenn der Strahl den Blip trifft. */}
              <TCircle
                cx={hx}
                cy={hy}
                fill="none"
                stroke={it.color}
                strokeWidth={1.4}
                f={(_, loop) => {
                  'worklet';
                  if (loop < pd) return { r: 3, opacity: 0 };
                  const k = ((loop - pd) % RADAR_TURN) / RADAR_TURN;
                  const s = k < 0.2 ? k / 0.2 : 1;
                  return { r: 3 * (1 + 3.4 * s), opacity: k < 0.2 ? 0.9 * (1 - s) : 0 };
                }}
              />
              <Circle cx={hx} cy={hy} r={7} fill={it.color} opacity={0.3} />
              <Circle cx={hx} cy={hy} r={3.4} fill={pe > 0 ? '#FFFFFF' : colors.bg} stroke={it.color} strokeWidth={pe > 0 ? 0 : 1.6} />
              {q.full && it.goal ? <Burst r={40} color={it.color} delay={1.6 + i * 0.15} /> : null}
            </G>
          );
        })}
        <Circle cx={C} cy={C} r={2} fill={colors.text} />
      </Layer>
    </>
  );
}
