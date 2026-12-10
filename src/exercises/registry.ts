import { BridgeDetector } from './bridge.ts'
import { LungeDetector } from './lunge.ts'
import { PlankDetector, type HoldState } from './plank.ts'
import { PushupDetector } from './pushup.ts'
import { SitupDetector } from './situp.ts'
import { SquatDetector } from './squat.ts'
import type { ExerciseInput } from './common.ts'
import type { RepState } from './RepDetector.ts'
import { GUIDES, type Guide } from './guides.ts'

export type ExerciseId = 'pushup' | 'squat' | 'situp' | 'plank' | 'lunge' | 'bridge'

export type ExerciseState = RepState | HoldState

/** Quello che ogni esercizio sa fare, qualunque sia il suo funzionamento interno. */
export interface ExerciseDetector {
  readonly state: ExerciseState
  update(input: ExerciseInput): ExerciseState
  reset(): void
}

export interface ExerciseDefinition {
  id: ExerciseId
  label: string
  /** 'reps' = conta ripetizioni; 'hold' = conta secondi. */
  kind: 'reps' | 'hold'
  create(): ExerciseDetector
  /** Riga con i valori in tempo reale (utile per regolare le soglie). */
  describeLive(state: ExerciseState): string
  guide: Guide
}

const bodyHint = (deviation: number): string => {
  if (Math.abs(deviation) < 5) return 'dritto'
  return deviation > 0 ? 'bacino basso' : 'bacino alto'
}

const deg = (n: number) => `${Math.round(n)}°`

export const EXERCISES: Record<ExerciseId, ExerciseDefinition> = {
  pushup: {
    id: 'pushup',
    label: 'Piegamenti',
    kind: 'reps',
    create: () => new PushupDetector(),
    describeLive: (s) => {
      if (s.kind !== 'reps' || !s.live) return 'Mettiti di fianco alla telecamera, in posizione di piegamento'
      const sag = s.live.metrics.sag ?? 0
      return `Gomito ${deg(s.live.angle)} · Corpo ${deg(Math.abs(sag))} ${bodyHint(sag)}${s.live.inPosition ? '' : ' · fuori posizione'}`
    },
    guide: GUIDES.pushup,
  },
  squat: {
    id: 'squat',
    label: 'Squat',
    kind: 'reps',
    create: () => new SquatDetector(),
    describeLive: (s) => {
      if (s.kind !== 'reps' || !s.live) return 'Mettiti in piedi davanti alla telecamera, corpo intero'
      const kneeIn = s.live.metrics.kneeIn
      const knees =
        kneeIn === undefined ? 'ginocchia non controllabili' : kneeIn <= 0.05 ? 'ginocchia ok' : `ginocchia strette del ${Math.round(kneeIn * 100)}%`
      return `Ginocchio ${deg(s.live.angle)} · ${knees}${s.live.inPosition ? '' : ' · fuori posizione'}`
    },
    guide: GUIDES.squat,
  },
  situp: {
    id: 'situp',
    label: 'Addominali',
    kind: 'reps',
    create: () => new SitupDetector(),
    describeLive: (s) => {
      if (s.kind !== 'reps' || !s.live) return 'Sdraiati di fianco alla telecamera, piedi a terra'
      return `Busto sollevato di ${deg(s.live.metrics.lift ?? 0)}${s.live.inPosition ? '' : ' · fuori posizione'}`
    },
    guide: GUIDES.situp,
  },
  lunge: {
    id: 'lunge',
    label: 'Affondi',
    kind: 'reps',
    create: () => new LungeDetector(),
    describeLive: (s) => {
      if (s.kind !== 'reps' || !s.live) return 'Mettiti in piedi davanti alla telecamera, corpo intero'
      return `Ginocchio davanti ${deg(s.live.angle)}${s.live.inPosition ? '' : ' · fuori posizione'}`
    },
    guide: GUIDES.lunge,
  },
  bridge: {
    id: 'bridge',
    label: 'Ponte glutei',
    kind: 'reps',
    create: () => new BridgeDetector(),
    describeLive: (s) => {
      if (s.kind !== 'reps' || !s.live) return 'Sdraiati di fianco alla telecamera, ginocchia piegate'
      return `Anca ${deg(s.live.metrics.hip ?? 0)}${s.live.inPosition ? '' : ' · fuori posizione'}`
    },
    guide: GUIDES.bridge,
  },
  plank: {
    id: 'plank',
    label: 'Plank',
    kind: 'hold',
    create: () => new PlankDetector(),
    describeLive: (s) => {
      if (s.kind !== 'hold' || !s.live) return 'Mettiti di fianco alla telecamera, in posizione di plank'
      return `Corpo ${deg(Math.abs(s.live.deviation))} ${bodyHint(s.live.deviation)}${s.live.inPosition ? '' : ' · fuori posizione'}`
    },
    guide: GUIDES.plank,
  },
}

export const EXERCISE_LIST: ExerciseDefinition[] = [EXERCISES.pushup, EXERCISES.squat, EXERCISES.situp, EXERCISES.plank, EXERCISES.lunge, EXERCISES.bridge]
