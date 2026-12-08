import { useSyncExternalStore } from 'react';

import type { RingInput, RingMetric } from '@/domain/rings';
import { kv } from '@/lib/kv';

/**
 * Design des oberen Bereichs auf „Heute“ (Grafik links, Werte mit Leiste rechts).
 * Die Auswahl bleibt gespeichert. Der Stand „Alles voll“ / „Überzogen“ ist nur eine Vorschau:
 * er lebt nur im Speicher und ist nach jedem App-Start wieder „Heute“ – damit nie Testwerte stehen bleiben.
 */

export const DESIGNS = ['original', 'skala', 'atom', 'bluete', 'equalizer', 'tacho', 'acht', 'radar'] as const;
export type HomeDesign = (typeof DESIGNS)[number];

export const DESIGN_LABEL: Record<HomeDesign, string> = {
  original: 'Original',
  skala: 'Skala',
  atom: 'Atom',
  bluete: 'Blüte',
  equalizer: 'Equalizer',
  tacho: 'Tacho',
  acht: 'Acht',
  radar: 'Radar',
};

export const DEFAULT_DESIGN: HomeDesign = 'skala';

export type PreviewMode = 'today' | 'full' | 'over';
export const PREVIEW_LABEL: Record<PreviewMode, string> = { today: 'Heute', full: 'Alles voll', over: 'Überzogen' };

const KEY = 'bodyos-home-design';

type State = { design: HomeDesign; preview: PreviewMode; replay: number; sheet: boolean; pendingSheet: boolean };

const listeners = new Set<() => void>();
let state: State | null = null;

function read(): State {
  if (!state) {
    const raw = kv.get(KEY);
    const design = DESIGNS.includes(raw as HomeDesign) ? (raw as HomeDesign) : DEFAULT_DESIGN;
    state = { design, preview: 'today', replay: 0, sheet: false, pendingSheet: false };
  }
  return state;
}

function update(patch: Partial<State>): void {
  state = { ...read(), ...patch };
  listeners.forEach((l) => l());
}

export function setHomeDesign(design: HomeDesign): void {
  kv.set(KEY, design);
  update({ design, replay: read().replay + 1 });
}

export function setPreviewMode(preview: PreviewMode): void {
  update({ preview, replay: read().replay + 1 });
}

/** Animation des oberen Bereichs noch einmal abspielen. */
export function replayHomeDesign(): void {
  update({ replay: read().replay + 1 });
}

/** Aus dem Profil: erst zurück zu „Heute“, dann öffnet „Heute“ die Auswahl (nach dem Schließen des Profils). */
export function requestDesignSheet(): void {
  update({ pendingSheet: true });
}

export function openDesignSheet(): void {
  update({ sheet: true, pendingSheet: false });
}

export function closeDesignSheet(): void {
  update({ sheet: false });
}

export function useHomeDesign(): State {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    read,
  );
}

/** Vorschau-Fortschritt für „Überzogen“ je Kennzahl (feste Testwerte). */
const OVER: Record<RingMetric, number> = {
  kcal: 1.18,
  protein: 1.26,
  training: 1.5,
  carbs: 1.22,
  fat: 1.3,
  fiber: 1.2,
  sleep: 1.15,
  steps: 1.4,
};

/** Fehlen Ziele (noch kein Profil), rechnet die Vorschau mit diesen – nur zum Ansehen, nie gespeichert. */
const PREVIEW_TARGETS = { kcal: 2000, proteinG: 150, carbsG: 250, fatG: 70, fiberG: 30 };

/** Eingabe für die Vorschau-Stände: alle Werte so, dass jede Kennzahl voll bzw. überzogen ist. */
export function previewInput(input: RingInput, mode: PreviewMode): RingInput {
  if (mode === 'today') return input;
  const p = (m: RingMetric) => (mode === 'full' ? 1 : OVER[m]);
  const t = input.targets ?? PREVIEW_TARGETS;
  const goal = input.trainingGoal ?? 2;
  return {
    ...input,
    targets: t,
    food: {
      kcal: Math.round(t.kcal * p('kcal')),
      proteinG: Math.round(t.proteinG * p('protein')),
      carbsG: Math.round(t.carbsG * p('carbs')),
      fatG: Math.round(t.fatG * p('fat')),
      fiberG: Math.round(t.fiberG * p('fiber')),
    },
    trainingGoal: goal,
    workoutsThisWeek: Math.round(goal * p('training')),
    trainedToday: false,
    sleepMinutes: Math.round(input.sleepGoalMinutes * p('sleep')),
    steps: Math.round(input.stepsGoal * p('steps')),
  };
}
