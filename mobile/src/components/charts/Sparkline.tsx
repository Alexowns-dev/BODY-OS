import { useState } from 'react';
import { View } from 'react-native';
import Svg, { Defs, LinearGradient, Path, Stop, Circle } from 'react-native-svg';

import { useResolveColor } from '@/theme/use-color';

/** Kleine Verlaufslinie ohne Achsen – zeigt nur die Richtung. */
export function Sparkline({ values, color: colorProp, height = 52 }: { values: number[]; color: string; height?: number }) {
  const color = useResolveColor()(colorProp);
  const [width, setWidth] = useState(0);
  const pad = 4;
  let line = '';
  let area = '';
  let last: { x: number; y: number } | null = null;
  if (width > 0 && values.length >= 2) {
    const min = Math.min(...values);
    const max = Math.max(...values);
    const span = Math.max(max - min, 0.5);
    const pts = values.map((v, i) => ({
      x: pad + (i / (values.length - 1)) * (width - pad * 2),
      y: pad + (1 - (v - min) / span) * (height - pad * 2),
    }));
    line = pts.map((p, i) => `${i ? 'L' : 'M'}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
    area = `${line} L${pts[pts.length - 1].x.toFixed(1)},${height} L${pts[0].x.toFixed(1)},${height} Z`;
    last = pts[pts.length - 1];
  }
  return (
    <View style={{ height }} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
      {line ? (
        <Svg width={width} height={height}>
          <Defs>
            <LinearGradient id="spark-fill" x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor={color} stopOpacity={0.28} />
              <Stop offset="1" stopColor={color} stopOpacity={0} />
            </LinearGradient>
          </Defs>
          <Path d={area} fill="url(#spark-fill)" />
          <Path d={line} stroke={color} strokeWidth={2.5} fill="none" strokeLinejoin="round" strokeLinecap="round" />
          {last ? <Circle cx={last.x} cy={last.y} r={4} fill={color} /> : null}
        </Svg>
      ) : null}
    </View>
  );
}
