import { useId } from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';

import { areas, space, type Area } from '@/theme/tokens';

/**
 * Feine Lichtlinie unter dem Kopfbereich eines Tabs (Ringe, „Als Nächstes“, Tagesübersicht):
 * trennt das Wichtigste dezent vom Rest – zur Mitte hin in der Bereichsfarbe, zu den Rändern weich auslaufend.
 */
export function HeroDivider({ area, afterOpen = false }: { area: Area; afterOpen?: boolean }) {
  // Eindeutige Verlaufs-ID je Linie – im Browser teilen sich alle SVGs einen Namensraum.
  const id = `hero-divider-${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  const color = areas[area].color;
  return (
    <View style={afterOpen ? styles.afterOpen : styles.afterCard} pointerEvents="none">
      <Svg width="100%" height={1}>
        <Defs>
          <LinearGradient id={id} x1="0" y1="0" x2="1" y2="0">
            <Stop offset="0" stopColor={color} stopOpacity={0} />
            <Stop offset="0.5" stopColor={color} stopOpacity={0.28} />
            <Stop offset="1" stopColor={color} stopOpacity={0} />
          </LinearGradient>
        </Defs>
        <Rect width="100%" height={1} fill={`url(#${id})`} />
      </Svg>
    </View>
  );
}

const styles = StyleSheet.create({
  // Unter einer Kachel: gleich viel Luft darüber und darunter (je 16 pt mit dem Screen-Abstand).
  afterCard: { height: 1, marginVertical: space.xs },
  // Unter offenem Inhalt ohne Kachel (Ringe auf „Heute“): der hat unten schon eigene Luft.
  afterOpen: { height: 1, marginTop: -space.xs, marginBottom: space.sm },
});
