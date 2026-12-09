import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { normalizeRecovery, RECOVERY_DEFAULT, toggleRecovery } from './recovery-metrics.ts';

describe('Erholung-Kachel: Auswahl', () => {
  it('säubert Gespeichertes', () => {
    assert.deepEqual(normalizeRecovery(undefined), RECOVERY_DEFAULT);
    assert.deepEqual(normalizeRecovery(['hrv', 'x', 'hrv', 'sleep']), ['hrv', 'sleep']);
    assert.deepEqual(normalizeRecovery(['bedtime', 'sleep', 'hrv', 'wake']), ['bedtime', 'sleep', 'hrv']);
    // Früher gab es einen Schlafwert – gespeichert wird er einfach übergangen.
    assert.deepEqual(normalizeRecovery(['score', 'sleep', 'bedtime']), ['sleep', 'bedtime']);
    assert.deepEqual(normalizeRecovery([]), RECOVERY_DEFAULT);
  });

  it('an/aus, mindestens einer, höchstens drei', () => {
    assert.deepEqual(toggleRecovery(['wake', 'sleep'], 'sleep'), ['wake']);
    assert.deepEqual(toggleRecovery(['wake'], 'wake'), ['wake']);
    assert.deepEqual(toggleRecovery(['wake'], 'hrv'), ['wake', 'hrv']);
    assert.deepEqual(toggleRecovery(['wake', 'sleep', 'bedtime'], 'hrv'), ['wake', 'sleep', 'hrv']);
  });
});
