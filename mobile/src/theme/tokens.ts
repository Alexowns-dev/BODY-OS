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
  bg: '#0B0C10',
  surface: '#15171D',
  surface2: '#1E2128',
  surfacePressed: '#252831',
  /** Kachel: Verlauf von oben nach unten, mit feinem Rand. */
  cardTop: '#17191F',
  cardBottom: '#131519',
  cardBorder: 'rgba(255, 255, 255, 0.055)',
  /** Glas-Karten: halbtransparent, damit der Farbschimmer des Bereichs durchscheint. */
  glass: 'rgba(255, 255, 255, 0.05)',
  glassPressed: 'rgba(255, 255, 255, 0.085)',
  glassBorder: 'rgba(255, 255, 255, 0.08)',
  /** Oberkante etwas heller – wirkt wie Lichtkante bei Glas. */
  glassEdge: 'rgba(255, 255, 255, 0.17)',
  border: 'rgba(255, 255, 255, 0.07)',
  /** Trennlinien in Listen und Karten. */
  separator: 'rgba(255, 255, 255, 0.07)',
  text: '#F5F6F8',
  textMuted: '#9A9FAD',
  textFaint: '#7F8594',
  accent: '#5EE0A0',
  accentPressed: '#4CC98B',
  accentSoft: 'rgba(94, 224, 160, 0.14)',
  onAccent: '#04130B',
  warn: '#F5A524',
  warnSoft: 'rgba(245, 165, 36, 0.14)',
  danger: '#F0524F',
  /** Kompakte Kopfzeile beim Scrollen (leicht durchscheinend). */
  header: 'rgba(11, 12, 16, 0.96)',
  /** Unausgefüllter Teil von Ringen und Balken. */
  track: 'rgba(255, 255, 255, 0.08)',
  /** Tab-Leiste in der Web-Vorschau. */
  tabBar: 'rgba(22, 24, 31, 0.86)',
} as const;

function area(color: string, rgb: string, soft = 0.15) {
  return { color, rgb, soft: `rgba(${rgb}, ${soft})`, glow: `rgba(${rgb}, 0.20)` };
}

/**
 * Jeder Bereich hat eine eigene Farbe – so erkennst du auf einen Blick, wo du bist.
 * Aktionen (Primär-Buttons, ✓) bleiben überall im Marken-Grün.
 */
export const areas = {
  today: area('#5EE0A0', '94, 224, 160'),
  training: area('#FF7A59', '255, 122, 89'),
  food: area('#FFB547', '255, 181, 71'),
  progress: area('#6FA8FF', '111, 168, 255'),
  coach: area('#B3A6FF', '179, 166, 255'),
};

/** Zusätzliche Kennzahl-Farben (Ringe, Makros). */
export const metricColors = {
  carbs: '#6FA8FF',
  fat: '#FF9F5A',
  fiber: '#C9CDDA',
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
  card: 22,
  pill: 999,
} as const;

/** Mindestgröße für Tap-Ziele (Einhand-Bedienung im Training). */
export const touch = {
  min: 44,
  large: 56,
} as const;

export const type = {
  largeTitle: { fontSize: 31, lineHeight: 37, fontWeight: '700', letterSpacing: -0.8 },
  title: { fontSize: 22, lineHeight: 27, fontWeight: '700', letterSpacing: -0.4 },
  headline: { fontSize: 17, lineHeight: 22, fontWeight: '700', letterSpacing: -0.2 },
  body: { fontSize: 16, lineHeight: 23, fontWeight: '400' },
  callout: { fontSize: 15, lineHeight: 21, fontWeight: '400' },
  caption: { fontSize: 13, lineHeight: 18, fontWeight: '500' },
  overline: { fontSize: 11.5, lineHeight: 15, fontWeight: '700', letterSpacing: 1.1, textTransform: 'uppercase' },
  /** Große Zahl pro Karte – tabellarische Ziffern, damit nichts springt. */
  metric: { fontSize: 40, lineHeight: 46, fontWeight: '700', letterSpacing: -1.2, fontVariant: ['tabular-nums'] },
  metricSmall: { fontSize: 22, lineHeight: 28, fontWeight: '700', letterSpacing: -0.5, fontVariant: ['tabular-nums'] },
} as const;

export type TypeVariant = keyof typeof type;

/** Titel und Zahlen in der Anzeigeschrift (Bricolage Grotesque), Text in DM Sans. */
export const typeFont: Record<TypeVariant, 'display' | 'body'> = {
  largeTitle: 'display',
  title: 'display',
  headline: 'display',
  body: 'body',
  callout: 'body',
  caption: 'body',
  overline: 'body',
  metric: 'display',
  metricSmall: 'display',
};

export const motion = {
  fast: 150,
  normal: 220,
  /** Federung für Sheets und Einblendungen: schnell, ohne Nachwippen. */
  spring: { damping: 26, stiffness: 320, mass: 1 },
  /** Druck-Feedback auf Karten und Buttons. */
  pressScale: 0.976,
} as const;
