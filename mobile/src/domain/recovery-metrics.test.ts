import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { normalizeRecovery, RECOVERY_DEFAULT, toggleRecovery } from './recovery-metrics.ts';

describe('Erholung-Kachel: Auswahl', () => {
  it('säubert Gespeichertes', () => {
    assert.deepEqual(normalizeRecovery(undefined), RECOVERY_DEFAULT);
    assert.deepEqual(normalizeRecovery(['hrv', 'x', 'hrv', 'sleep']), ['hrv', 'sleep']);
    assert.deepEqual(normalizeRecovery(['score', 'sleep', 'hrv', 'wake']), ['score', 'sleep', 'hrv']);
    assert.deepEqual(normalizeRecovery([]), RECOVERY_DEFAULT);
  });

  it('an/aus, mindestens einer, höchstens drei', () => {
    assert.deepEqual(toggleRecovery(['score', 'sleep'], 'sleep'), ['score']);
    assert.deepEqual(toggleRecovery(['score'], 'score'), ['score']);
    assert.deepEqual(toggleRecovery(['score'], 'hrv'), ['score', 'hrv']);
    assert.deepEqual(toggleRecovery(['score', 'sleep', 'bedtime'], 'hrv'), ['score', 'sleep', 'hrv']);
  });
});
