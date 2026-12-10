// Dall'allenamento guidato ai salvataggi: cosa mandare al database e come costruire la lista degli esercizi.
import type { PlanItem } from '../plan/workoutPlan.ts'
import { CATALOG, exerciseById, type FitnessLevelKey } from './catalogAccess.ts'
import type { CoachItem, CoachOptions, Done, Tempo } from './plan.ts'
import { DEFAULT_OPTIONS, POSITION_CHOICES, REST_CHOICES } from './plan.ts'

export interface WorkoutToSave {
  /** Esercizio riconosciuto dal gioco (quello che dà i punti). */
  exercise: string
  validReps: number
  seconds: number
}

/**
 * Cosa salvare dopo l'allenamento: le ripetizioni e i secondi fatti, uniti per esercizio del gioco
 * (piegamenti larghi + piegamenti diamante = "Piegamenti"). Gli esercizi senza conteggio non danno punti.
 */
export function workoutsToSave(items: readonly CoachItem[], done: readonly Done[]): WorkoutToSave[] {
  const byExercise = new Map<string, WorkoutToSave>()
  items.forEach((item, i) => {
    const d = done[i]
    if (!item.trackAs || !d) return
    const hold = item.kind === 'hold'
    if (hold ? d.seconds < 1 : d.reps < 1) return
    const entry = byExercise.get(item.trackAs) ?? { exercise: item.trackAs, validReps: 0, seconds: 0 }
    entry.validReps += hold ? 0 : d.reps
    entry.seconds += d.seconds
    byExercise.set(item.trackAs, entry)
  })
  return [...byExercise.values()].map((w) => ({ ...w, seconds: Math.max(1, Math.round(w.seconds)) }))
}

/** Un esercizio del catalogo come voce dell'allenamento guidato. */
export function itemFromCatalog(id: string, level: FitnessLevelKey = 'beginner', sets = 3): CoachItem {
  const e = exerciseById(id)
  return { exercise: e.id, label: e.label, kind: e.kind, sets, amount: e.amount[level], perSide: e.perSide ?? false, trackAs: e.trackAs }
}

/** Una voce della scheda come voce dell'allenamento guidato. */
export function itemFromPlan(it: PlanItem): CoachItem {
  return {
    exercise: it.exercise,
    label: it.label,
    kind: it.reps !== undefined ? 'reps' : 'hold',
    sets: it.sets,
    amount: it.reps ?? it.seconds ?? 1,
    perSide: it.perSide,
    trackAs: it.trackAs,
  }
}

/** Se non c'è la scheda: tre esercizi di base, un po' per tutto il corpo. */
export function starterItems(level: FitnessLevelKey = 'beginner'): CoachItem[] {
  return ['pushup', 'squat', 'plank'].map((id) => itemFromCatalog(id, level))
}

/** Quantità minime/massime per i selettori. */
export function amountRange(item: Pick<CoachItem, 'kind'>): { min: number; max: number; step: number } {
  return item.kind === 'hold' ? { min: 5, max: 300, step: 5 } : { min: 1, max: 100, step: 1 }
}

/** Sostituisce l'esercizio di una voce con un altro del catalogo, tenendo le serie e adattando la quantità. */
export function swapExercise(item: CoachItem, id: string, level: FitnessLevelKey = 'beginner'): CoachItem {
  const next = itemFromCatalog(id, level, item.sets)
  // se si resta nello stesso tipo (ripetizioni → ripetizioni) si tiene la quantità scelta
  return next.kind === item.kind ? { ...next, amount: item.amount } : next
}

export const CATALOG_IDS: readonly string[] = CATALOG.map((e) => e.id)

// ───── Ricordare le scelte per la volta dopo ─────

const KEY = 'fitarena.coach-options'
type Reader = Pick<Storage, 'getItem'>
type Writer = Pick<Storage, 'setItem'>
const defaultStore = () => (typeof localStorage === 'undefined' ? null : localStorage)

const closest = (value: number, choices: readonly number[]) => choices.reduce((best, c) => (Math.abs(c - value) < Math.abs(best - value) ? c : best), choices[0])

export function loadOptions(store: Reader | null = defaultStore()): CoachOptions {
  try {
    const raw = store?.getItem(KEY)
    if (!raw) return DEFAULT_OPTIONS
    const v: unknown = JSON.parse(raw)
    if (typeof v !== 'object' || v === null) return DEFAULT_OPTIONS
    const o = v as Record<string, unknown>
    const tempo: Tempo = o.tempo === 'slow' || o.tempo === 'fast' ? o.tempo : 'normal'
    return {
      tempo,
      restSeconds: typeof o.restSeconds === 'number' ? closest(o.restSeconds, REST_CHOICES) : DEFAULT_OPTIONS.restSeconds,
      positionSeconds: typeof o.positionSeconds === 'number' ? closest(o.positionSeconds, POSITION_CHOICES) : DEFAULT_OPTIONS.positionSeconds,
    }
  } catch {
    return DEFAULT_OPTIONS
  }
}

export function saveOptions(options: CoachOptions, store: Writer | null = defaultStore()) {
  try {
    store?.setItem(KEY, JSON.stringify(options))
  } catch {
    // modalità privata: valgono finché l'app resta aperta
  }
}
