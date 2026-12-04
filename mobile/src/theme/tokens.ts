/**
 * BODY OS Designsystem – einzige Quelle für Farben, Abstände, Radien und Schrift.
 * Dunkles, ruhiges Design mit einem Akzent. Siehe PROJEKT.md §4.
 */

export const colors = {
  bg: '#0A0C0B',
  surface: '#141816',
  surface2: '#1C211F',
  surfacePressed: '#232926',
  border: '#262C29',
  text: '#F2F5F3',
  textMuted: '#8A938E',
  textFaint: '#5C645F',
  accent: '#3FD68A',
  accentPressed: '#35B977',
  accentSoft: 'rgba(63, 214, 138, 0.14)',
  onAccent: '#04130B',
  warn: '#F5A524',
  warnSoft: 'rgba(245, 165, 36, 0.14)',
  danger: '#F0524F',
} as const;

/**
 * Jeder Bereich hat eine eigene Farbe – so erkennst du auf einen Blick, wo du bist.
 * Aktionen (Primär-Buttons, ✓) bleiben überall im Marken-Grün.
 */
export const areas = {
  today: { color: '#3FD68A', soft: 'rgba(63, 214, 138, 0.14)', glow: 'rgba(63, 214, 138, 0.20)' },
  training: { color: '#FF7348', soft: 'rgba(255, 115, 72, 0.15)', glow: 'rgba(255, 115, 72, 0.20)' },
  food: { color: '#FFC24B', soft: 'rgba(255, 194, 75, 0.15)', glow: 'rgba(255, 194, 75, 0.17)' },
  progress: { color: '#58A6FF', soft: 'rgba(88, 166, 255, 0.15)', glow: 'rgba(88, 166, 255, 0.20)' },
  coach: { color: '#A991FF', soft: 'rgba(169, 145, 255, 0.16)', glow: 'rgba(169, 145, 255, 0.20)' },
} as const;

export type Area = keyof typeof areas;

export const space = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  xxl: 32,
} as const;

export const radius = {
  field: 12,
  card: 20,
  pill: 999,
} as const;

/** Mindestgröße für Tap-Ziele (Einhand-Bedienung im Training). */
export const touch = {
  min: 44,
  large: 56,
} as const;

export const type = {
  largeTitle: { fontSize: 34, lineHeight: 41, fontWeight: '700', letterSpacing: 0.2 },
  title: { fontSize: 22, lineHeight: 28, fontWeight: '700' },
  headline: { fontSize: 17, lineHeight: 22, fontWeight: '600' },
  body: { fontSize: 17, lineHeight: 24, fontWeight: '400' },
  callout: { fontSize: 15, lineHeight: 20, fontWeight: '400' },
  caption: { fontSize: 13, lineHeight: 18, fontWeight: '500' },
  overline: { fontSize: 12, lineHeight: 16, fontWeight: '600', letterSpacing: 0.8, textTransform: 'uppercase' },
  /** Große Zahl pro Karte – tabellarische Ziffern, damit nichts springt. */
  metric: { fontSize: 40, lineHeight: 46, fontWeight: '700', fontVariant: ['tabular-nums'] },
  metricSmall: { fontSize: 22, lineHeight: 28, fontWeight: '600', fontVariant: ['tabular-nums'] },
} as const;

export type TypeVariant = keyof typeof type;

export const motion = {
  fast: 150,
  normal: 220,
  /** Federung für Sheets und Einblendungen: schnell, ohne Nachwippen. */
  spring: { damping: 26, stiffness: 320, mass: 1 },
  /** Druck-Feedback auf Karten und Buttons. */
  pressScale: 0.97,
} as const;
