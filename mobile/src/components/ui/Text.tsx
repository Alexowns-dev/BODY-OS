import { StyleSheet, Text as RNText, useWindowDimensions, type TextProps, type TextStyle } from 'react-native';

import { fontFamily, type FontKind } from '@/theme/fonts';
import { colors, type as typeScale, typeFont, type TypeVariant } from '@/theme/tokens';

type Tone = 'default' | 'muted' | 'faint' | 'accent' | 'warn' | 'danger' | 'onAccent';

const toneColor: Record<Tone, string> = {
  default: colors.text,
  muted: colors.textMuted,
  faint: colors.textFaint,
  accent: colors.accent,
  warn: colors.warn,
  danger: colors.danger,
  onAccent: colors.onAccent,
};

type Props = TextProps & {
  variant?: TypeVariant;
  tone?: Tone;
  align?: TextStyle['textAlign'];
  /** Schrift abweichend von der Variante – z. B. eine Zahl in der Anzeigeschrift. */
  font?: FontKind;
};

/**
 * Größere iOS-Schrift (Einstellungen → Anzeige → Textgröße) wächst mit – aber nur so weit, wie die Seiten es tragen:
 * Text höchstens 1,35-fach (größte normale Stufe), große Zahlen höchstens 1,2-fach. Bei normaler Schrift ändert
 * sich nichts.
 */
const MAX_TEXT_SCALE = 1.35;
const MAX_NUMBER_SCALE = 1.2;

export function Text({ variant = 'body', tone = 'default', align, font, style, ...rest }: Props) {
  const { fontScale } = useWindowDimensions();
  const flat = StyleSheet.flatten([typeScale[variant] as TextStyle, { color: toneColor[tone], textAlign: align }, style]) ?? {};
  // Stärke steckt in der Schriftdatei – sonst rechnet iOS die Schrift zusätzlich künstlich fett.
  const family = flat.fontFamily ?? fontFamily(font ?? typeFont[variant], flat.fontWeight);
  const maxScale = rest.maxFontSizeMultiplier ?? ((flat.fontSize ?? 17) >= 28 ? MAX_NUMBER_SCALE : MAX_TEXT_SCALE);
  const grown = Math.min(fontScale, maxScale);
  // Einzeilige Texte mit größerer Schrift: lieber bis zur normalen Größe verkleinern als abschneiden.
  const fit = grown > 1 && rest.numberOfLines === 1 && rest.adjustsFontSizeToFit === undefined ? { adjustsFontSizeToFit: true, minimumFontScale: 1 / grown } : null;
  return <RNText maxFontSizeMultiplier={maxScale} {...fit} {...rest} style={[flat, { fontFamily: family, fontWeight: 'normal' }]} />;
}
