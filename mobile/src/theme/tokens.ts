/**
 * BODY OS Designsystem – einzige Quelle für Farben, Abstände, Radien und Schrift.
 * Dunkles, ruhiges Design mit einem Akzent. Siehe PROJEKT.md §4.
 */

export type Scheme = 'dark';

/** Hex-Farbe (#RRGGBB) mit Deckkraft – z. B. für leicht eingefärbte Ring-Spuren. Andere Formate bleiben unverändert. */
export function withAlpha(color: string, alpha: number): string {
  const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(color);
  if (!m) return color;
  return `rgba(${parseInt(m[1], 16)}, ${parseInt(m[2], 16)}, ${parseInt(m[3], 16)}, ${alpha})`;
}

/** Früher Hell/Dunkel – BODY OS ist jetzt bewusst nur dunkel. Bleibt für SVG/Symbole als Durchreiche. */
export function resolveColor(color: string, _scheme?: Scheme): string {
  return color;
}

/**
 * Abgestufte dunkle Flächen wie bei iOS: Hintergrund fast schwarz, Karten eine Stufe heller,
 * Eingabefelder noch eine Stufe. Kanten nur angedeutet – Tiefe entsteht über Helligkeit, nicht über Rahmen.
 */
export const colors = {
  bg: '#0A0C0B',
  surface: '#161A18',
  surface2: '#212624',
  surfacePressed: '#262C29',
  /** Glas-Karten: halbtransparent, damit der Farbschimmer des Bereichs durchscheint. */
  glass: 'rgba(255, 255, 255, 0.05)',
  glassPressed: 'rgba(255, 255, 255, 0.085)',
  glassBorder: 'rgba(255, 255, 255, 0.08)',
  /** Oberkante etwas heller – wirkt wie Lichtkante bei Glas. */
  glassEdge: 'rgba(255, 255, 255, 0.17)',
  border: 'rgba(255, 255, 255, 0.07)',
  /** Trennlinien in Listen und Karten – etwas deutlicher als Ränder. */
  separator: 'rgba(255, 255, 255, 0.11)',
  text: '#F2F5F3',
  textMuted: '#959E99',
  textFaint: '#626A65',
  accent: '#3FD68A',
  accentPressed: '#35B977',
  accentSoft: 'rgba(63, 214, 138, 0.14)',
  onAccent: '#04130B',
  warn: '#F5A524',
  warnSoft: 'rgba(245, 165, 36, 0.14)',
  danger: '#F0524F',
  /** Kompakte Kopfzeile beim Scrollen (leicht durchscheinend). */
  header: 'rgba(10, 12, 11, 0.96)',
  /** Unausgefüllter Teil von Ringen und Balken. */
  track: 'rgba(255, 255, 255, 0.08)',
  /** Tab-Leiste in der Web-Vorschau. */
  tabBar: 'rgba(28, 33, 31, 0.92)',
} as const;

function area(color: string, rgb: string, soft = 0.15) {
  return { color, soft: `rgba(${rgb}, ${soft})`, glow: `rgba(${rgb}, 0.20)` };
}

/**
 * Jeder Bereich hat eine eigene Farbe – so erkennst du auf einen Blick, wo du bist.
 * Aktionen (Primär-Buttons, ✓) bleiben überall im Marken-Grün.
 */
export const areas = {
  today: area('#3FD68A', '63, 214, 138', 0.14),
  training: area('#FF7348', '255, 115, 72'),
  food: area('#FFC24B', '255, 194, 75'),
  progress: area('#58A6FF', '88, 166, 255'),
  coach: area('#A991FF', '169, 145, 255', 0.16),
};

/** Zusätzliche Kennzahl-Farben (Ringe, Makros). */
export const metricColors = {
  carbs: '#5AC8FA',
  fat: '#FF9F0A',
  fiber: '#8BD450',
  sleep: '#7D7AFF',
  steps: '#3DDBB4',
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
  card: 18,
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
