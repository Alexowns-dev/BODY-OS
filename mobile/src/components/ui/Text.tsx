import { StyleSheet, Text as RNText, type TextProps, type TextStyle } from 'react-native';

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

export function Text({ variant = 'body', tone = 'default', align, font, style, ...rest }: Props) {
  const flat = StyleSheet.flatten([typeScale[variant] as TextStyle, { color: toneColor[tone], textAlign: align }, style]) ?? {};
  // Stärke steckt in der Schriftdatei – sonst rechnet iOS die Schrift zusätzlich künstlich fett.
  const family = flat.fontFamily ?? fontFamily(font ?? typeFont[variant], flat.fontWeight);
  return <RNText {...rest} style={[flat, { fontFamily: family, fontWeight: 'normal' }]} />;
}
