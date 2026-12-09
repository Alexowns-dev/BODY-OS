/// <reference types="node" />
import assert from 'node:assert/strict';
import { afterEach, describe, it, mock } from 'node:test';

import { fetchJson } from './fetch-json.ts';

const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
  mock.timers.reset();
});

/** fetch, das erst antwortet, wenn es abgebrochen wird – wie ein Netz, das hängt. */
function hangingFetch() {
  return (_url: unknown, init?: { signal?: AbortSignal }) =>
    new Promise<Response>((_resolve, reject) => {
      init?.signal?.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')));
    });
}

describe('fetchJson', () => {
  it('liefert JSON und Status', async () => {
    globalThis.fetch = (async () => new Response('{"a":1}', { status: 200 })) as typeof fetch;
    assert.deepEqual(await fetchJson('https://x.test', { service: 'Test' }), { status: 200, json: { a: 1 } });
  });

  it('Fehlerstatus: kein JSON, Status kommt zurück', async () => {
    globalThis.fetch = (async () => new Response('nope', { status: 404 })) as typeof fetch;
    assert.deepEqual(await fetchJson('https://x.test', { service: 'Test' }), { status: 404, json: null });
  });

  it('kein Netz: deutsche Meldung statt „Network request failed“', async () => {
    globalThis.fetch = (async () => {
      throw new TypeError('Network request failed');
    }) as typeof fetch;
    await assert.rejects(fetchJson('https://x.test', { service: 'Test' }), /Keine Verbindung zu Test/);
  });

  it('hängendes Netz: bricht nach dem Zeitlimit mit klarer Meldung ab', async () => {
    mock.timers.enable({ apis: ['setTimeout'] });
    globalThis.fetch = hangingFetch() as typeof fetch;
    const p = fetchJson('https://x.test', { service: 'Test', timeoutMs: 10_000 });
    mock.timers.tick(10_000);
    await assert.rejects(p, /Test antwortet gerade nicht/);
  });

  it('vom Aufrufer abgebrochen: keine Fehlermeldung erfunden, Abbruch wird weitergereicht', async () => {
    globalThis.fetch = hangingFetch() as typeof fetch;
    const ctrl = new AbortController();
    const p = fetchJson('https://x.test', { service: 'Test', signal: ctrl.signal });
    ctrl.abort();
    await assert.rejects(p, (e: unknown) => e instanceof DOMException && e.name === 'AbortError');
  });

  it('unlesbare Antwort: eigene Meldung', async () => {
    globalThis.fetch = (async () => new Response('<html>', { status: 200 })) as typeof fetch;
    await assert.rejects(fetchJson('https://x.test', { service: 'Test' }), /unlesbare Antwort/);
  });
});
