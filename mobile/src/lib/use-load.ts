import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * Lädt Daten, sobald der Bildschirm sichtbar wird, und erneut bei `reload()`
 * oder wenn sich `key` ändert (z. B. eine ID oder ein Suchbegriff).
 */
export function useLoad<T>(load: () => Promise<T>, key = '') {
  const [data, setData] = useState<T | undefined>(undefined);
  const [error, setError] = useState<Error | null>(null);
  const [version, setVersion] = useState(0);
  const loadRef = useRef(load);

  useEffect(() => {
    loadRef.current = load;
  });

  useFocusEffect(
    useCallback(() => {
      let alive = true;
      loadRef
        .current()
        .then((d) => {
          if (alive) {
            setData(d);
            setError(null);
          }
        })
        .catch((e: unknown) => {
          if (alive) setError(e instanceof Error ? e : new Error(String(e)));
        });
      return () => {
        alive = false;
      };
      // `key` und `version` lösen bewusst ein Neuladen aus.
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [key, version]),
  );

  const reload = useCallback(() => setVersion((v) => v + 1), []);
  return { data, error, reload };
}
