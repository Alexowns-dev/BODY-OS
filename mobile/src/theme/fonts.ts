import { BricolageGrotesque_500Medium } from '@expo-google-fonts/bricolage-grotesque/500Medium';
import { BricolageGrotesque_600SemiBold } from '@expo-google-fonts/bricolage-grotesque/600SemiBold';
import { BricolageGrotesque_700Bold } from '@expo-google-fonts/bricolage-grotesque/700Bold';
import { BricolageGrotesque_800ExtraBold } from '@expo-google-fonts/bricolage-grotesque/800ExtraBold';
import { DMSans_300Light } from '@expo-google-fonts/dm-sans/300Light';
import { DMSans_400Regular } from '@expo-google-fonts/dm-sans/400Regular';
import { DMSans_500Medium } from '@expo-google-fonts/dm-sans/500Medium';
import { DMSans_600SemiBold } from '@expo-google-fonts/dm-sans/600SemiBold';
import { DMSans_700Bold } from '@expo-google-fonts/dm-sans/700Bold';
import type { TextStyle } from 'react-native';

/**
 * Zwei Schriften: Bricolage Grotesque für Titel und große Zahlen („Anzeige“), DM Sans für alles andere.
 * Jede Stärke ist eine eigene Datei – darum wird aus Stärke + Art die passende Familie gewählt
 * (eine Stärke allein würde die Schrift auf dem iPhone sonst künstlich fett rechnen).
 */
export const FONT_FILES = {
  BricolageGrotesque_500Medium,
  BricolageGrotesque_600SemiBold,
  BricolageGrotesque_700Bold,
  BricolageGrotesque_800ExtraBold,
  DMSans_300Light,
  DMSans_400Regular,
  DMSans_500Medium,
  DMSans_600SemiBold,
  DMSans_700Bold,
};

export type FontKind = 'display' | 'body';

const DISPLAY: Record<number, string> = {
  500: 'BricolageGrotesque_500Medium',
  600: 'BricolageGrotesque_600SemiBold',
  700: 'BricolageGrotesque_700Bold',
  800: 'BricolageGrotesque_800ExtraBold',
};
const BODY: Record<number, string> = {
  300: 'DMSans_300Light',
  400: 'DMSans_400Regular',
  500: 'DMSans_500Medium',
  600: 'DMSans_600SemiBold',
  700: 'DMSans_700Bold',
};

function weightNumber(w: TextStyle['fontWeight']): number {
  if (w === undefined || w === 'normal') return 400;
  if (w === 'bold') return 700;
  const n = typeof w === 'number' ? w : parseInt(w, 10);
  return Number.isFinite(n) ? n : 400;
}

/** Familie für Art und Stärke – nächstliegende vorhandene Stärke. */
export function fontFamily(kind: FontKind, weight?: TextStyle['fontWeight']): string {
  const table = kind === 'display' ? DISPLAY : BODY;
  const want = weightNumber(weight);
  const keys = Object.keys(table).map(Number);
  const best = keys.reduce((a, b) => (Math.abs(b - want) < Math.abs(a - want) ? b : a));
  return table[best];
}

/** Stil für Eingabefelder und eigene Texte außerhalb von <Text>. */
export function bodyFont(weight: TextStyle['fontWeight'] = '400'): TextStyle {
  return { fontFamily: fontFamily('body', weight), fontWeight: 'normal' };
}

/**
 * Große Zahlenfelder: Passt die Zahl nicht mehr in `width`, wird die Schrift gerade so weit kleiner,
 * dass sie ganz sichtbar bleibt statt über den Rand zu laufen. Ziffern zählen 0,68 em (Tabellenziffern
 * der Display-Schrift, mit etwas Luft), Komma und Punkt 0,25 em.
 */
export function fitFontSize(text: string, base: number, width: number): number {
  let em = 0;
  for (const ch of text) em += ch === ',' || ch === '.' ? 0.25 : 0.68;
  return em === 0 ? base : Math.min(base, Math.floor(width / em));
}
