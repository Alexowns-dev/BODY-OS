import { useId } from 'react';
import { View } from 'react-native';
import Svg, { Circle, Defs, LinearGradient, RadialGradient, Stop } from 'react-native-svg';

import { areas } from '@/theme/tokens';

/**
 * Das Zeichen des Coaches: die Coach-Kugel als ruhiges, kleines Symbol (ohne Animation) –
 * überall dort, wo früher das Funkel-Symbol stand. Die große, lebendige Kugel bleibt im Coach selbst.
 */
export function CoachMark({ size = 24, glow = false }: { size?: number; glow?: boolean }) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '');
  const c = size / 2;
  const id = (n: string) => `cm${n}${uid}`;
  return (
    <View
      style={[
        { width: size, height: size, borderRadius: c },
        glow && { shadowColor: areas.coach.color, shadowOpacity: 0.7, shadowRadius: size * 0.35, shadowOffset: { width: 0, height: 0 } },
      ]}
      accessible={false}>
      <Svg width={size} height={size}>
        <Defs>
          <RadialGradient id={id('base')} cx="50%" cy="55%" r="60%">
            <Stop offset="0" stopColor="#6A4FE0" />
            <Stop offset="1" stopColor="#1E1450" />
          </RadialGradient>
          <RadialGradient id={id('a')} cx="32%" cy="34%" r="45%">
            <Stop offset="0" stopColor="#B79CFF" stopOpacity={0.95} />
            <Stop offset="1" stopColor="#B79CFF" stopOpacity={0} />
          </RadialGradient>
          <RadialGradient id={id('b')} cx="74%" cy="58%" r="42%">
            <Stop offset="0" stopColor="#4FA8FF" stopOpacity={0.85} />
            <Stop offset="1" stopColor="#4FA8FF" stopOpacity={0} />
          </RadialGradient>
          <RadialGradient id={id('c')} cx="46%" cy="82%" r="36%">
            <Stop offset="0" stopColor="#FF6FD8" stopOpacity={0.8} />
            <Stop offset="1" stopColor="#FF6FD8" stopOpacity={0} />
          </RadialGradient>
          <RadialGradient id={id('shine')} cx="34%" cy="24%" r="36%">
            <Stop offset="0" stopColor="#FFFFFF" stopOpacity={0.75} />
            <Stop offset="1" stopColor="#FFFFFF" stopOpacity={0} />
          </RadialGradient>
          <RadialGradient id={id('shade')} cx="50%" cy="50%" r="50%">
            <Stop offset="0.7" stopColor="#000000" stopOpacity={0} />
            <Stop offset="1" stopColor="#0B0620" stopOpacity={0.5} />
          </RadialGradient>
          <LinearGradient id={id('rim')} x1="0.2" y1="0" x2="0.8" y2="1">
            <Stop offset="0" stopColor="#FFFFFF" stopOpacity={0.65} />
            <Stop offset="0.5" stopColor="#FFFFFF" stopOpacity={0.05} />
            <Stop offset="1" stopColor="#9FD0FF" stopOpacity={0.4} />
          </LinearGradient>
        </Defs>
        {['base', 'a', 'b', 'c', 'shade', 'shine'].map((n) => (
          <Circle key={n} cx={c} cy={c} r={c} fill={`url(#${id(n)})`} />
        ))}
        <Circle cx={c} cy={c} r={c - 0.5} stroke={`url(#${id('rim')})`} strokeWidth={1} fill="none" />
      </Svg>
    </View>
  );
}
