/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { SAMPLE } from './gymbook.fixture.ts';
import { parseCsv, parseGymBookLogs } from './gymbook.ts';

describe('GymBook-Import (Parser)', () => {
  it('liest CSV mit Anführungszeichen', () => {
    assert.deepEqual(parseCsv('a,"b,c","d ""e"""\r\n1,2,3'), [
      ['a', 'b,c', 'd "e"'],
      ['1', '2', '3'],
    ]);
  });

  it('gruppiert Trainings nach Tag und Name und liest Werte', () => {
    const { workouts, skippedRows } = parseGymBookLogs(SAMPLE);
    assert.equal(skippedRows, 0);
    assert.deepEqual(
      workouts.map((w) => [w.day, w.title, w.sets.length]),
      [
        ['2025-01-01', null, 2],
        ['2025-01-02', 'Oberkörper', 3],
      ],
    );
    const [cardio, plank] = workouts[0].sets;
    assert.deepEqual([cardio.durationS, cardio.distanceM, cardio.weightKg], [360, 1000, null]);
    assert.deepEqual([plank.durationS, plank.reps, plank.weightKg], [45, null, null]);
    const upper = workouts[1].sets;
    assert.deepEqual(
      upper.map((s) => [s.at, s.exercise, s.setType, s.weightKg, s.reps, s.skipped]),
      [
        ['2025-01-02T18:00', 'Bankdrücken mit Langhantel', 'warmup', 20, 12, false],
        ['2025-01-02T18:02', 'Bankdrücken mit Langhantel', 'work', 40.5, 8, true],
        ['2025-01-02T18:05', 'Rudern am Kabel Sitzend', 'work', 50, 10, false],
      ],
    );
    assert.equal(upper[1].note, 'schwer, aber "sauber"');
  });

  it('lehnt andere Dateien ab', () => {
    assert.throws(() => parseGymBookLogs('Name,Bereich\nX,Y'), /keine GymBook-Trainingsdatei/);
  });
});
