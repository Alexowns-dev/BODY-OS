/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { EXERCISE_CATALOG } from './exercise-catalog.ts';
import { muscleGroupOf, setsPerGroup, untrained, volumeText } from './muscle-volume.ts';

describe('Sätze je Muskelgruppe', () => {
  it('Hauptmuskel voll, mitarbeitend halb, je Übung eine Gruppe nur einmal', () => {
    const list = setsPerGroup([
      { primary: ['Brustmuskeln'], secondary: ['Schultermuskeln', 'Armstrecker'], sets: 3 },
      { primary: ['Kapuzenmuskel', 'Rückenmuskeln'], secondary: ['Armbeuger'], sets: 4 },
      { primary: ['Armstrecker'], secondary: [], sets: 2 },
      { primary: ['Brustmuskeln'], secondary: ['Brustmuskeln'], sets: 1 },
    ]);
    const of = (g: string) => list.find((x) => x.group === g)?.sets;
    assert.equal(of('Brust'), 4);
    assert.equal(of('Rücken'), 4, 'zwei Rückenmuskeln als Hauptmuskel zählen einmal');
    assert.equal(of('Schultern'), 1.5);
    assert.equal(of('Trizeps'), 3.5);
    assert.equal(of('Bizeps'), 2);
    assert.equal(list[0].sets >= list[list.length - 1].sets, true, 'absteigend sortiert');
    assert.ok(untrained(list).includes('Waden'));
    assert.match(volumeText(list) ?? '', /Trizeps 3,5/);
    assert.equal(volumeText([]), null);
  });

  it('jeder Muskel im Katalog ist einer Gruppe zugeordnet (außer Adduktoren)', () => {
    const muscles = new Set(EXERCISE_CATALOG.flatMap((e) => [...e.primary, ...e.secondary]));
    const missing = [...muscles].filter((m) => m && !muscleGroupOf(m) && m !== 'Adduktoren');
    assert.deepEqual(missing, []);
  });

  it('Kardio und Dehnen zählen nicht als Kraftsätze', () => {
    const list = setsPerGroup([
      { area: 'Kardio', primary: ['Quadrizeps', 'Oberschenkelbeuger', 'Wadenmuskeln'], secondary: ['Gesässmuskeln'], sets: 1 },
      { area: 'Dehnen', primary: ['Quadrizeps'], secondary: [], sets: 2 },
      { area: 'Beine', primary: ['Quadrizeps'], secondary: ['Gesässmuskeln'], sets: 3 },
    ]);
    assert.deepEqual(list, [
      { group: 'Quadrizeps', sets: 3 },
      { group: 'Gesäß', sets: 1.5 },
    ]);
  });

  it('ignoriert leere oder kaputte Angaben', () => {
    assert.deepEqual(setsPerGroup([{ primary: [], secondary: [], sets: 5 }, { primary: ['Brustmuskeln'], secondary: [], sets: 0 }]), []);
  });
});
