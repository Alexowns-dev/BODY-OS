import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';

import { useToday } from './use-today';

/**
 * Lädt Daten, sobald der Bildschirm sichtbar wird, und erneut bei `reload()`,
 * wenn sich `key` ändert (z. B. eine ID oder ein Suchbegriff) oder ein neuer Tag beginnt.
 */
export function useLoad<T>(load: () => Promise<T>, key = '') {
  const [data, setData] = useState<T | undefined>(undefined);
  const [error, setError] = useState<Error | null>(null);
  const [version, setVersion] = useState(0);
  const today = useToday();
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
      // `key`, `version` und `today` lösen bewusst ein Neuladen aus.
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [key, version, today]),
  );

  const reload = useCallback(() => setVersion((v) => v + 1), []);
  return { data, error, reload };
}
