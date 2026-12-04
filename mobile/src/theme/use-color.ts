import type { Scheme } from './tokens';

/** BODY OS ist nur dunkel. */
export function useScheme(): Scheme {
  return 'dark';
}

/** Farben sind feste Werte – bleibt als Durchreiche für SVG, Symbole und Navigation. */
export function useResolveColor(): (color: string) => string {
  return (color: string) => color;
}
