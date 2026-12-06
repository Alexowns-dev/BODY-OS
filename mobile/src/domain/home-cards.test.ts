import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { DEFAULT_HOME, hiddenCards, HOME_CARDS, moveCard, normalizeHome, orderFromPositions } from './home-cards.ts';

describe('Karten auf „Heute“', () => {
  it('nimmt ohne Einstellung die bisherige Anordnung', () => {
    assert.deepEqual(normalizeHome(undefined), DEFAULT_HOME);
    assert.deepEqual(normalizeHome('kaputt'), DEFAULT_HOME);
  });

  it('wirft Unbekanntes und Doppeltes raus, erlaubt aber eine leere Liste', () => {
    assert.deepEqual(normalizeHome(['weight', 'quatsch', 'weight', 'coach', 3]), ['weight', 'coach']);
    assert.deepEqual(normalizeHome([]), []);
  });

  it('bietet nur nicht angezeigte Karten zum Hinzufügen an', () => {
    const hidden = hiddenCards(['coach', 'weight']);
    assert.equal(hidden.includes('coach'), false);
    assert.equal(hidden.length, HOME_CARDS.length - 2);
    assert.deepEqual(hiddenCards([...HOME_CARDS]), []);
  });

  it('verschiebt Karten und bleibt in den Grenzen', () => {
    assert.deepEqual(moveCard(['coach', 'training', 'weight'], 0, 2), ['training', 'weight', 'coach']);
    assert.deepEqual(moveCard(['coach', 'training', 'weight'], 2, -5), ['weight', 'coach', 'training']);
    assert.deepEqual(moveCard(['coach', 'training'], 7, 0), ['coach', 'training']);
  });

  it('liest die Reihenfolge nach dem Ziehen und verwirft kaputte Positionen', () => {
    assert.deepEqual(orderFromPositions(['coach', 'training', 'weight'], { coach: 2, training: 0, weight: 1 }), [
      'training',
      'weight',
      'coach',
    ]);
    assert.deepEqual(orderFromPositions(['coach', 'training'], { coach: 0, training: 0 }), ['coach', 'training']);
    assert.deepEqual(orderFromPositions(['coach', 'training'], { coach: 1 }), ['coach', 'training']);
  });
});
