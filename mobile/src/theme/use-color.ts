import { useColorScheme } from 'react-native';

import { resolveColor, type Scheme } from './tokens';

/** Aktuelles Design (Hell/Dunkel) – reagiert sofort auf den Umschalter im Profil. */
export function useScheme(): Scheme {
  return useColorScheme() === 'light' ? 'light' : 'dark';
}

/** Löst dynamische Farben für SVG, Symbole und Navigation in feste Werte auf. */
export function useResolveColor(): (color: string) => string {
  const scheme = useScheme();
  return (color: string) => resolveColor(color, scheme);
}
