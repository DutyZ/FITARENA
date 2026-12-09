// La "scheda": quali esercizi, quante serie e ripetizioni, in quali giorni. Funzione pura e testata.
import { directionOf, type BodyProfile, type Direction, type FitnessLevel } from './body.ts'
import type { ExerciseId } from '../exercises/registry.ts'

export interface PlanItem {
  exercise: ExerciseId
  sets: number
  /** Ripetizioni per serie (esercizi a ripetizioni). */
  reps?: number
  /** Secondi per serie (plank). */
  seconds?: number
  /** Riposo tra le serie, in secondi. */
  restSeconds: number
}

export interface PlanDay {
  /** 0 = lunedì … 6 = domenica. */
  weekday: number
  name: string
  items: PlanItem[]
  /** Durata approssimativa della seduta. */
  minutes: number
}

export interface WorkoutPlan {
  week: number
  direction: Direction
  days: PlanDay[]
  /** Consigli fuori dagli allenamenti, in linea con l'obiettivo. */
  tips: string[]
}

export const WEEKDAYS = ['Lunedì', 'Martedì', 'Mercoledì', 'Giovedì', 'Venerdì', 'Sabato', 'Domenica']

/** In quali giorni allenarsi: distanziati per lasciare riposo tra una seduta e l'altra. */
export const SCHEDULE: Record<number, number[]> = {
  1: [2],
  2: [0, 3],
  3: [0, 2, 4],
  4: [0, 1, 3, 5],
  5: [0, 1, 3, 4, 5],
  6: [0, 1, 2, 3, 4, 5],
}

/** Valori di partenza per serie, per livello (settimana 1). */
const BASE: Record<FitnessLevel, Record<ExerciseId, { reps?: number; seconds?: number; sets: number }>> = {
  beginner: {
    pushup: { reps: 6, sets: 3 },
    squat: { reps: 10, sets: 3 },
    situp: { reps: 8, sets: 3 },
    plank: { seconds: 20, sets: 3 },
  },
  intermediate: {
    pushup: { reps: 12, sets: 3 },
    squat: { reps: 18, sets: 3 },
    situp: { reps: 15, sets: 3 },
    plank: { seconds: 40, sets: 3 },
  },
  advanced: {
    pushup: { reps: 20, sets: 4 },
    squat: { reps: 30, sets: 4 },
    situp: { reps: 25, sets: 4 },
    plank: { seconds: 75, sets: 4 },
  },
}

/** Recupero tra le serie: per dimagrire più breve (più ritmo), per la massa più lungo (più forza). */
const REST: Record<Direction, number> = { lose: 30, maintain: 45, gain: 60 }

/** Le sedute alternano due combinazioni; con 1-3 giorni si fa tutto il corpo ogni volta. */
const FULL_BODY: ExerciseId[] = ['squat', 'pushup', 'situp', 'plank']
const SESSION_A: ExerciseId[] = ['pushup', 'situp', 'plank']
const SESSION_B: ExerciseId[] = ['squat', 'pushup', 'plank']

/** Quanto cresce il carico: +8% a settimana, fino alla settimana 4; poi si riparte con un po' più di base. */
export const PROGRESSION_PER_WEEK = 0.08
export const PLAN_WEEKS = 4

function scale(value: number, week: number): number {
  return Math.round(value * (1 + PROGRESSION_PER_WEEK * (week - 1)))
}

/** Settimana del ciclo (1..4) per la data data la partenza del piano. */
export function planWeek(startedAt: Date, now: Date = new Date()): number {
  const weeks = Math.floor((now.getTime() - startedAt.getTime()) / (7 * 86_400_000))
  return (Math.max(0, weeks) % PLAN_WEEKS) + 1
}

export function buildWorkoutPlan(p: Pick<BodyProfile, 'level' | 'workoutDays' | 'weightKg' | 'targetWeightKg' | 'age'>, week = 1): WorkoutPlan {
  const direction = directionOf(p)
  const days = SCHEDULE[Math.min(6, Math.max(1, p.workoutDays))]
  const fullBody = p.workoutDays <= 3
  const base = BASE[p.level]
  // Con l'obiettivo di massa si fa un'ulteriore serie sugli esercizi di spinta e gambe
  const extraSet = direction === 'gain' ? 1 : 0
  const rest = REST[direction]

  const plan: PlanDay[] = days.map((weekday, i) => {
    const exercises = fullBody ? FULL_BODY : i % 2 === 0 ? SESSION_A : SESSION_B
    const items: PlanItem[] = exercises.map((exercise) => {
      const b = base[exercise]
      const sets = b.sets + (extraSet && (exercise === 'pushup' || exercise === 'squat') ? 1 : 0)
      return b.reps !== undefined
        ? { exercise, sets, reps: scale(b.reps, week), restSeconds: rest }
        : { exercise, sets, seconds: scale(b.seconds ?? 20, week), restSeconds: rest }
    })
    const work = items.reduce((t, it) => t + it.sets * (it.reps !== undefined ? it.reps * 3 : (it.seconds ?? 0)), 0)
    const resting = items.reduce((t, it) => t + it.sets * it.restSeconds, 0)
    return {
      weekday,
      name: fullBody ? 'Tutto il corpo' : i % 2 === 0 ? 'Spinta e addominali' : 'Gambe e spinta',
      items,
      minutes: Math.max(5, Math.round((work + resting) / 60 / 5) * 5),
    }
  })

  return { week, direction, days: plan, tips: tipsFor(direction, p.workoutDays) }
}

function tipsFor(direction: Direction, days: number): string[] {
  const common = ['Riscaldati 3-5 minuti prima di cominciare (mobilità di spalle, anche e caviglie).', 'Dormi 7-9 ore: è lì che il corpo recupera.']
  if (direction === 'lose') {
    return [
      'Cammina almeno 30 minuti nei giorni di riposo: aiuta a consumare calorie senza stancarti troppo.',
      'Recuperi brevi tra le serie: tengono il battito alto.',
      ...common,
    ]
  }
  if (direction === 'gain') {
    return [
      'Con il solo corpo libero, per crescere devi aumentare la difficoltà: rallenta la discesa (3 secondi) e fai pause in basso.',
      'Mangia le calorie indicate ogni giorno, anche quando non ti alleni.',
      ...common,
    ]
  }
  return [
    days <= 2 ? 'Con pochi giorni, cerca di non saltare nessuna seduta: la costanza conta più dell’intensità.' : 'Cambia ogni tanto il ritmo: una settimana più veloce, una più lenta.',
    ...common,
  ]
}

/** "3 × 12" oppure "3 × 40 s". */
export function describeItem(it: PlanItem): string {
  return it.reps !== undefined ? `${it.sets} × ${it.reps}` : `${it.sets} × ${it.seconds} s`
}
