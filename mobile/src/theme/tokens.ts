/**
 * BODY OS Designsystem – einzige Quelle für Farben, Abstände, Radien und Schrift.
 * Dunkles, ruhiges Design mit einem Akzent. Siehe PROJEKT.md §4.
 */

import { DynamicColorIOS, Platform } from 'react-native';

export type Scheme = 'dark' | 'light';

/**
 * Hell/Dunkel ohne Umbau aller Bildschirme: Auf dem iPhone ist jede Farbe eine
 * „dynamische“ Farbe, die iOS selbst passend zum gewählten Design auflöst
 * (umschalten über Appearance.setColorScheme). Im Browser wird das Design beim
 * Laden gewählt. Für SVG und native Module gibt es `resolveColor`.
 */
function webScheme(): Scheme {
  if (Platform.OS !== 'web' || typeof localStorage === 'undefined') return 'dark';
  const pref = localStorage.getItem('bodyos-theme');
  if (pref === 'light') return 'light';
  if (pref === 'system' && typeof matchMedia !== 'undefined') {
    return matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
  }
  return 'dark';
}
const WEB_SCHEME = webScheme();

const registry = new Map<unknown, Record<Scheme, string>>();

function dyn(dark: string, light: string): string {
  if (Platform.OS === 'ios') {
    const value = DynamicColorIOS({ dark, light });
    registry.set(value, { dark, light });
    return value as unknown as string;
  }
  return WEB_SCHEME === 'light' ? light : dark;
}

/** Dynamische Farbe → fester Farbwert für das aktuelle Design (für SVG, Symbole, Navigation). */
export function resolveColor(color: string, scheme: Scheme): string {
  return registry.get(color)?.[scheme] ?? color;
}

export const colors = {
  bg: dyn('#0A0C0B', '#F4F6F5'),
  surface: dyn('#141816', '#FFFFFF'),
  surface2: dyn('#1C211F', '#EDF0EE'),
  surfacePressed: dyn('#232926', '#E3E7E5'),
  border: dyn('#262C29', '#DCE1DE'),
  text: dyn('#F2F5F3', '#0F1411'),
  textMuted: dyn('#8A938E', '#5D6661'),
  textFaint: dyn('#5C645F', '#9BA39E'),
  accent: dyn('#3FD68A', '#1E9E5E'),
  accentPressed: dyn('#35B977', '#188A51'),
  accentSoft: dyn('rgba(63, 214, 138, 0.14)', 'rgba(30, 158, 94, 0.12)'),
  onAccent: dyn('#04130B', '#FFFFFF'),
  warn: dyn('#F5A524', '#C47A00'),
  warnSoft: dyn('rgba(245, 165, 36, 0.14)', 'rgba(196, 122, 0, 0.12)'),
  danger: dyn('#F0524F', '#D63A37'),
  /** Kompakte Kopfzeile beim Scrollen (leicht durchscheinend). */
  header: dyn('rgba(10, 12, 11, 0.96)', 'rgba(244, 246, 245, 0.96)'),
  /** Unausgefüllter Teil von Ringen und Balken. */
  track: dyn('rgba(255, 255, 255, 0.07)', 'rgba(15, 20, 17, 0.07)'),
  /** Tab-Leiste in der Web-Vorschau. */
  tabBar: dyn('rgba(28, 33, 31, 0.92)', 'rgba(255, 255, 255, 0.92)'),
} as const;

function area(dark: string, light: string, rgbDark: string, rgbLight: string, soft = 0.15) {
  return {
    color: dyn(dark, light),
    soft: dyn(`rgba(${rgbDark}, ${soft})`, `rgba(${rgbLight}, 0.12)`),
    glow: dyn(`rgba(${rgbDark}, 0.20)`, `rgba(${rgbLight}, 0.16)`),
  };
}

/**
 * Jeder Bereich hat eine eigene Farbe – so erkennst du auf einen Blick, wo du bist.
 * Aktionen (Primär-Buttons, ✓) bleiben überall im Marken-Grün. Im hellen Design
 * etwas kräftiger, damit Schrift auf Weiß lesbar bleibt.
 */
export const areas = {
  today: area('#3FD68A', '#1E9E5E', '63, 214, 138', '30, 158, 94', 0.14),
  training: area('#FF7348', '#E5582B', '255, 115, 72', '229, 88, 43'),
  food: area('#FFC24B', '#CC8A0E', '255, 194, 75', '204, 138, 14'),
  progress: area('#58A6FF', '#2B7BD9', '88, 166, 255', '43, 123, 217'),
  coach: area('#A991FF', '#7356E0', '169, 145, 255', '115, 86, 224', 0.16),
};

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
