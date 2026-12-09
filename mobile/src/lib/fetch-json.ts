/**
 * JSON aus dem Netz holen – mit Zeitlimit und verständlichen deutschen Meldungen statt „Network request failed“.
 * `signal` vom Aufrufer (z. B. weitergetippt) bricht ab, ohne dass daraus eine Fehlermeldung wird.
 */
export async function fetchJson(
  url: string,
  opts: { service: string; headers?: Record<string, string>; signal?: AbortSignal; timeoutMs?: number },
): Promise<{ status: number; json: Record<string, unknown> | null }> {
  const { service, headers, signal, timeoutMs = 10_000 } = opts;
  const ctrl = new AbortController();
  let timedOut = false;
  const stop = () => ctrl.abort();
  if (signal?.aborted) stop();
  else signal?.addEventListener('abort', stop);
  const timer = setTimeout(() => {
    timedOut = true;
    ctrl.abort();
  }, timeoutMs);

  const fail = (e: unknown): unknown => {
    // Vom Aufrufer abgebrochen: Fehler unverändert weitergeben – der Aufrufer weiß, dass er das war.
    if (signal?.aborted && !timedOut) return e;
    if (timedOut) return new Error(`${service} antwortet gerade nicht. Versuch es gleich noch einmal.`);
    return new Error(`Keine Verbindung zu ${service}. Prüf dein Internet und versuch es noch einmal.`);
  };

  try {
    let res: Response;
    try {
      res = await fetch(url, { headers, signal: ctrl.signal });
    } catch (e) {
      throw fail(e);
    }
    if (!res.ok) return { status: res.status, json: null };
    try {
      return { status: res.status, json: (await res.json()) as Record<string, unknown> };
    } catch (e) {
      if (e instanceof SyntaxError) throw new Error(`${service} hat eine unlesbare Antwort geschickt.`);
      throw fail(e);
    }
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', stop);
  }
}
