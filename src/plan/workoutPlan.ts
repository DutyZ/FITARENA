// La "scheda": quali esercizi, quante serie e ripetizioni, in quali giorni. Funzioni pure e testate.
//
// La scheda cambia da sola ogni BLOCK_WEEKS settimane ("blocco"): a ogni blocco gli esercizi ruotano e, ogni due
// blocchi, la fase sale (STAGE_NAMES) con varianti più difficili. Dentro il blocco la seconda settimana ha qualche
// ripetizione in più.
import type { ExerciseId } from '../exercises/registry.ts'
import { directionOf, type BodyProfile, type Direction, type FitnessLevel } from './body.ts'
import { CATALOG, type Category, type PlanExercise } from './catalog.ts'

export interface PlanItem {
  /** Id nel catalogo (es. "diamond_pushup"). */
  exercise: string
  label: string
  category: Category
  tier: number
  sets: number
  /** Ripetizioni per serie (esercizi a ripetizioni). */
  reps?: number
  /** Secondi per serie (esercizi a tenuta, come il plank). */
  seconds?: number
  /** La quantità è per lato / per gamba. */
  perSide: boolean
  /** Riposo tra le serie, in secondi. */
  restSeconds: number
  /** Esercizio che la telecamera usa per contarlo (undefined = si fa senza conteggio). */
  trackAs?: ExerciseId
  howTo: string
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
  /** Blocco (0 = primo) e settimana dentro il blocco (1..BLOCK_WEEKS). */
  block: number
  weekInBlock: number
  /** Fase raggiunta: 0 = Basi … MAX_STAGE. */
  stage: number
  stageName: string
  direction: Direction
  days: PlanDay[]
  /** Consigli fuori dagli allenamenti, in linea con l'obiettivo. */
  tips: string[]
}

export const WEEKDAYS = ['Lunedì', 'Martedì', 'Mercoledì', 'Giovedì', 'Venerdì', 'Sabato', 'Domenica']

/** Ogni quante settimane la scheda si rinnova. */
export const BLOCK_WEEKS = 2
export const MAX_STAGE = 4
export const STAGE_NAMES = ['Basi', 'Costruzione', 'Intensità', 'Sfida', 'Élite']

/** Da quale fase si parte, in base al livello dichiarato. */
export const START_STAGE: Record<FitnessLevel, number> = { beginner: 0, intermediate: 1, advanced: 2 }

/** In quali giorni allenarsi: distanziati per lasciare riposo tra una seduta e l'altra. */
export const SCHEDULE: Record<number, number[]> = {
  1: [2],
  2: [0, 3],
  3: [0, 2, 4],
  4: [0, 1, 3, 5],
  5: [0, 1, 3, 4, 5],
  6: [0, 1, 2, 3, 4, 5],
}

/** Quanto cresce il carico dalla prima alla seconda settimana del blocco. */
export const PROGRESSION_PER_WEEK = 0.08

const BASE_SETS: Record<FitnessLevel, number> = { beginner: 3, intermediate: 3, advanced: 4 }
/** Recupero tra le serie: per dimagrire più breve (più ritmo), per la massa più lungo (più forza). */
const REST: Record<Direction, number> = { lose: 30, maintain: 45, gain: 60 }

// ───────────── Dove siamo nel piano ─────────────

export interface PlanPosition {
  /** Settimane trascorse dall'inizio (0 = la prima). */
  weekIndex: number
  block: number
  /** 1..BLOCK_WEEKS */
  weekInBlock: number
  /** Giorni che mancano al prossimo rinnovo della scheda. */
  daysToNextBlock: number
}

export function planPosition(startedAt: Date, now: Date = new Date()): PlanPosition {
  const days = Math.max(0, Math.floor((now.getTime() - startedAt.getTime()) / 86_400_000))
  const weekIndex = Math.floor(days / 7)
  const blockDays = BLOCK_WEEKS * 7
  return {
    weekIndex,
    block: Math.floor(days / blockDays),
    weekInBlock: (weekIndex % BLOCK_WEEKS) + 1,
    daysToNextBlock: blockDays - (days % blockDays),
  }
}

/**
 * Fase della scheda: parte dal livello dichiarato e sale di uno ogni due blocchi (4 settimane), così la difficoltà
 * cresce con calma. Ogni blocco però cambia comunque gli esercizi, ruotando tra quelli della fase.
 */
export function stageFor(level: FitnessLevel, block: number): number {
  return Math.min(MAX_STAGE, START_STAGE[level] + Math.ceil(Math.max(0, block) / 2))
}

// ───────────── Scelta degli esercizi ─────────────

type Template = 'full' | 'A' | 'B'

/** Quali gruppi muscolari, in ordine di importanza: gli esercizi di una seduta sono i primi N. */
const SLOTS: Record<Template, Category[]> = {
  full: ['legs', 'push', 'core', 'back', 'push', 'core', 'legs'],
  A: ['push', 'core', 'push', 'back', 'core', 'push'],
  B: ['legs', 'push', 'core', 'legs', 'back', 'core'],
}

const TEMPLATE_NAME: Record<Template, string> = { full: 'Tutto il corpo', A: 'Spinta e addominali', B: 'Gambe e core' }

/**
 * Sceglie un esercizio per un "posto" della seduta: tra quelli non ancora usati, i più difficili che la
 * fase permette (tier ≤ fase + 1). Se il gruppo ha finito le scelte, passa a un altro gruppo.
 */
function pick(pool: readonly PlanExercise[], category: Category, maxTier: number, used: Set<string>, rotate: number): PlanExercise | null {
  const free = (list: readonly PlanExercise[]) => list.filter((e) => !used.has(e.id))
  const inCategory = free(pool.filter((e) => e.category === category))
  const allowed = inCategory.filter((e) => e.tier <= maxTier).sort((a, b) => b.tier - a.tier)
  // le due difficoltà più alte permesse; "rotate" cambia la scelta da un giorno all'altro
  const top = allowed.filter((e) => e.tier >= (allowed[0]?.tier ?? 0) - 1)
  if (top.length > 0) return top[rotate % top.length]
  const harder = inCategory.filter((e) => e.tier === maxTier + 1)
  if (harder.length > 0) return harder[rotate % harder.length]
  // gruppo esaurito: il più adatto tra gli altri gruppi
  const others = free(pool).filter((e) => e.tier <= maxTier + 1).sort((a, b) => Math.abs(a.tier - maxTier) - Math.abs(b.tier - maxTier))
  return others[0] ?? null
}

function tipsFor(direction: Direction, days: number, stage: number): string[] {
  const common = ['Riscaldati 3-5 minuti prima di cominciare (mobilità di spalle, anche e caviglie).', 'Dormi 7-9 ore: è lì che il corpo recupera.']
  const stageTip = stage >= 3 ? 'Sei in una fase impegnativa: se un esercizio è troppo duro, torna alla versione più semplice e fai meno ripetizioni fatte bene.' : ''
  const list =
    direction === 'lose'
      ? ['Cammina almeno 30 minuti nei giorni di riposo: aiuta a consumare calorie senza stancarti troppo.', 'Recuperi brevi tra le serie: tengono il battito alto.']
      : direction === 'gain'
        ? [
            'Per far crescere i muscoli a corpo libero devi aumentare la difficoltà: scendi lento (3 secondi) e fai una pausa in basso.',
            'Mangia le calorie indicate ogni giorno, anche quando non ti alleni, con proteine a ogni pasto.',
          ]
        : [days <= 2 ? 'Con pochi giorni, cerca di non saltare nessuna seduta: la costanza conta più dell’intensità.' : 'Cambia ogni tanto il ritmo: una settimana più veloce, una più lenta.']
  return [...list, ...(stageTip ? [stageTip] : []), ...common]
}

export type PlanInput = Pick<BodyProfile, 'level' | 'workoutDays' | 'exercisesPerSession' | 'weightKg' | 'targetWeightKg' | 'age'>

/** La scheda di un certo blocco e settimana (di default il primo giorno del piano). */
export function buildWorkoutPlan(p: PlanInput, block = 0, weekInBlock = 1): WorkoutPlan {
  const direction = directionOf(p)
  const stage = stageFor(p.level, block)
  const maxTier = stage + 1
  const dayCount = Math.min(6, Math.max(1, p.workoutDays))
  const perSession = Math.min(6, Math.max(3, p.exercisesPerSession))
  const gain = direction === 'gain'
  // Chi vuole mettere massa salta gli esercizi "da fiato" (salti, scalatori): servono più forza e meno cardio
  const pool = CATALOG.filter((e) => !(gain && e.cardio))
  const progress = 1 + PROGRESSION_PER_WEEK * (Math.max(1, weekInBlock) - 1)

  const days: PlanDay[] = SCHEDULE[dayCount].map((weekday, dayIndex) => {
    const template: Template = dayCount <= 3 ? 'full' : dayIndex % 2 === 0 ? 'A' : 'B'
    const used = new Set<string>()
    const items: PlanItem[] = []
    for (const category of SLOTS[template].slice(0, perSession)) {
      const e = pick(pool, category, maxTier, used, dayIndex + block * 2)
      if (!e) continue
      used.add(e.id)
      items.push(toItem(e, p.level, stage, direction, progress))
    }
    // il lavoro più impegnativo prima, quando si è freschi
    items.sort((a, b) => b.tier - a.tier)
    return { weekday, name: TEMPLATE_NAME[template], items, minutes: estimateMinutes(items) }
  })

  return { block, weekInBlock, stage, stageName: STAGE_NAMES[stage], direction, days, tips: tipsFor(direction, p.workoutDays, stage) }
}

function toItem(e: PlanExercise, level: FitnessLevel, stage: number, direction: Direction, progress: number): PlanItem {
  const amount = Math.max(1, Math.round(e.amount[level] * progress))
  // più serie con la fase e, per la massa, sulle spinte e sulle gambe; mai oltre 5
  const sets = Math.min(5, BASE_SETS[level] + (stage >= 3 ? 1 : 0) + (direction === 'gain' && (e.category === 'push' || e.category === 'legs') ? 1 : 0))
  return {
    exercise: e.id,
    label: e.label,
    category: e.category,
    tier: e.tier,
    sets,
    ...(e.kind === 'reps' ? { reps: amount } : { seconds: amount }),
    perSide: e.perSide ?? false,
    restSeconds: REST[direction] + (e.tier >= 4 ? 15 : 0),
    trackAs: e.trackAs,
    howTo: e.howTo,
  }
}

/** ~3 secondi a ripetizione (il doppio se da fare per lato) + i recuperi, arrotondato a 5 minuti. */
function estimateMinutes(items: PlanItem[]): number {
  let seconds = 0
  for (const it of items) {
    const side = it.perSide ? 2 : 1
    seconds += it.sets * side * (it.reps !== undefined ? it.reps * 3 : (it.seconds ?? 0)) + it.sets * it.restSeconds
  }
  return Math.max(5, Math.round(seconds / 60 / 5) * 5)
}

/** La seduta di oggi (null = giorno di riposo) e la prossima in programma. weekday: 0 = lunedì … 6 = domenica. */
export function sessionForToday(plan: WorkoutPlan, weekday: number): { today: PlanDay | null; next: PlanDay | null } {
  const today = plan.days.find((d) => d.weekday === weekday) ?? null
  const later = plan.days.filter((d) => d.weekday > weekday)
  // dopo l'ultimo giorno della settimana si riparte dal primo
  const next = later[0] ?? plan.days.find((d) => d.weekday !== weekday) ?? null
  return { today, next }
}

/** "3 × 12", "3 × 12 per lato", "3 × 40 s". */
export function describeItem(it: PlanItem): string {
  const amount = it.reps !== undefined ? `${it.reps}` : `${it.seconds} s`
  return `${it.sets} × ${amount}${it.perSide ? ' per lato' : ''}`
}
