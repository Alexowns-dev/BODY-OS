import { Text as RNText, type TextProps, type TextStyle } from 'react-native';

import { colors, type as typeScale, type TypeVariant } from '@/theme/tokens';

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
};

export function Text({ variant = 'body', tone = 'default', align, style, ...rest }: Props) {
  return (
    <RNText
      {...rest}
      style={[typeScale[variant] as TextStyle, { color: toneColor[tone], textAlign: align }, style]}
    />
  );
}
