// Allenamento guidato ("il coach"): l'app ti segue a voce per tutta la seduta, serie dopo serie.
//
// Qui c'è solo la parte che si può provare senza telefono né audio: dato l'elenco degli esercizi e le opzioni
// (ritmo, recupero, tempo per posizionarsi) costruisce la LINEA DEL TEMPO dell'allenamento: una sequenza di
// tratti (preparati, 3-2-1, ripetizioni, pausa…) ciascuno con le frasi da dire e il secondo in cui dirle.
// La schermata poi non fa altro che far scorrere il tempo e leggere questa linea.

/** Un esercizio della seduta. */
export interface CoachItem {
  /** Id nel catalogo della scheda (es. "pushup", "plank"): serve anche per mostrare l'esempio animato. */
  exercise: string
  label: string
  kind: 'reps' | 'hold'
  sets: number
  /** Ripetizioni per serie (kind = reps) o secondi per serie (kind = hold). */
  amount: number
  /** Si fa da entrambi i lati: ogni serie ha due metà. */
  perSide: boolean
  /** Esercizio che l'app sa contare per i punti (senza: si fa guidato ma non dà punti). */
  trackAs?: string
}

export type Tempo = 'slow' | 'normal' | 'fast'

export interface CoachOptions {
  /** Velocità delle ripetizioni. */
  tempo: Tempo
  /** Pausa tra una serie e l'altra, in secondi. */
  restSeconds: number
  /** Secondi per mettersi in posizione prima di ogni nuovo esercizio. */
  positionSeconds: number
}

export const DEFAULT_OPTIONS: CoachOptions = { tempo: 'normal', restSeconds: 30, positionSeconds: 10 }

/** Secondi per una ripetizione, per ogni ritmo. */
export const TEMPO_SECONDS: Record<Tempo, number> = { slow: 4, normal: 3, fast: 2 }
export const TEMPO_LABEL: Record<Tempo, string> = { slow: 'Lento', normal: 'Normale', fast: 'Veloce' }

export const REST_CHOICES = [15, 30, 45, 60, 90] as const
export const POSITION_CHOICES = [5, 10, 15, 20] as const

/** Quanto dura il "3, 2, 1" e quanto la pausa prima di una nuova serie e per cambiare lato. */
export const COUNTDOWN_SECONDS = 3
export const READY_SECONDS = 5
export const SWITCH_SECONDS = 5

/** Esercizi che si fanno più in fretta delle altre ripetizioni (alternati): ritmo ridotto. */
const QUICK = new Set(['mountain_climber', 'bicycle'])
const MIN_REP_SECONDS = 1.2

/** Secondi per ripetizione di un esercizio con il ritmo scelto. */
export function repSeconds(item: Pick<CoachItem, 'exercise'>, tempo: Tempo): number {
  const base = TEMPO_SECONDS[tempo]
  return QUICK.has(item.exercise) ? Math.max(MIN_REP_SECONDS, Math.round(base * 6) / 10) : base
}

export type SegmentKind = 'prepare' | 'ready' | 'countdown' | 'work' | 'switch' | 'rest'

/** Una frase da dire `at` secondi dopo l'inizio del tratto. */
export interface Cue {
  at: number
  say: string
}

export interface Segment {
  kind: SegmentKind
  /** Secondo (dall'inizio dell'allenamento) in cui inizia e quanto dura. */
  start: number
  duration: number
  /** Quale esercizio (0 = primo), quale serie (da 1) e quale lato (0 o 1). */
  item: number
  set: number
  side: 0 | 1
  cues: Cue[]
  /** Solo per il lavoro a ripetizioni: secondi per ripetizione. */
  repSeconds?: number
  /** Solo per la pausa: l'esercizio è finito (la prossima è una cosa nuova). */
  exerciseEnd?: boolean
}

export interface Timeline {
  items: CoachItem[]
  options: CoachOptions
  segments: Segment[]
  /** Durata totale in secondi. */
  total: number
}

const SIDE_NAME = ['destro', 'sinistro'] as const
const NUMBER_WORD = ['zero', 'uno', 'due', 'tre'] as const

const plural = (n: number, one: string, many: string) => (n === 1 ? one : many)

/** "12", "40 secondi": cosa fare in una serie, a voce. */
function amountText(item: CoachItem): string {
  return item.kind === 'hold' ? `${item.amount} secondi` : `${item.amount} ripetizioni`
}

/** Frase di apertura di un nuovo esercizio. */
export function introText(item: CoachItem, index: number, positionSeconds: number): string {
  if (positionSeconds < 10) return `${item.label}. Posizionati.`
  const lead = index === 0 ? 'Cominciamo. Primo esercizio' : 'Prossimo esercizio'
  const side = item.perSide ? ' per lato' : ''
  return `${lead}: ${item.label}, ${item.sets} serie da ${amountText(item)}${side}. Hai ${positionSeconds} secondi per posizionarti.`
}

/** Le frasi del lavoro: "Vai", poi 1, 2, 3… oppure i secondi del plank. */
function workCues(item: CoachItem, side: 0 | 1, rep: number): Cue[] {
  const sideWord = item.perSide ? ` Lato ${SIDE_NAME[side]}.` : ''
  if (item.kind === 'hold') {
    const total = item.amount
    const cues: Cue[] = [{ at: 0, say: `Vai! Tieni la posizione.${sideWord}` }]
    for (let s = 10; s <= total - 5; s += 10) cues.push({ at: s, say: `${s} secondi` })
    if (total >= 5) for (let k = 3; k >= 1; k--) cues.push({ at: total - k, say: NUMBER_WORD[k] })
    return cues
  }
  const cues: Cue[] = [{ at: 0, say: `Vai!${sideWord}` }]
  // il numero si dice 1 secondo dopo il "Vai", poi a ogni ripetizione
  for (let k = 1; k <= item.amount; k++) cues.push({ at: 1 + (k - 1) * rep, say: String(k) })
  return cues
}

function round1(n: number): number {
  return Math.round(n * 10) / 10
}

/** La linea del tempo dell'allenamento: tutti i tratti, uno dopo l'altro, con le frasi da dire. */
export function buildTimeline(items: readonly CoachItem[], options: CoachOptions = DEFAULT_OPTIONS): Timeline {
  const segments: Segment[] = []
  let clock = 0
  const push = (seg: Omit<Segment, 'start'>) => {
    segments.push({ ...seg, start: clock })
    clock = round1(clock + seg.duration)
  }

  const rest = Math.max(5, Math.round(options.restSeconds))
  const position = Math.max(3, Math.round(options.positionSeconds))

  items.forEach((item, i) => {
    const sides = item.perSide ? 2 : 1
    const rep = repSeconds(item, options.tempo)
    const workSeconds = item.kind === 'hold' ? item.amount : round1(item.amount * rep)

    const prepareCues: Cue[] = [{ at: 0, say: introText(item, i, position) }]
    if (position >= 10) prepareCues.push({ at: position - 5, say: 'Cinque secondi' })
    push({ kind: 'prepare', duration: position, item: i, set: 1, side: 0, cues: prepareCues })

    for (let set = 1; set <= item.sets; set++) {
      if (set > 1) push({ kind: 'ready', duration: READY_SECONDS, item: i, set, side: 0, cues: [{ at: 0, say: `Serie ${set} di ${item.sets}. In posizione.` }] })
      for (let s = 0; s < sides; s++) {
        const side = s as 0 | 1
        if (side === 1) push({ kind: 'switch', duration: SWITCH_SECONDS, item: i, set, side, cues: [{ at: 0, say: `Cambia lato. Ora il ${SIDE_NAME[1]}.` }] })
        push({
          kind: 'countdown',
          duration: COUNTDOWN_SECONDS,
          item: i,
          set,
          side,
          cues: [1, 2, 3].map((n) => ({ at: n - 1, say: NUMBER_WORD[4 - n] })),
        })
        push({ kind: 'work', duration: workSeconds, item: i, set, side, cues: workCues(item, side, rep), ...(item.kind === 'reps' ? { repSeconds: rep } : {}) })
      }
      const last = i === items.length - 1 && set === item.sets
      if (!last) {
        const exerciseEnd = set === item.sets
        const cues: Cue[] = [{ at: 0, say: `${exerciseEnd ? 'Esercizio finito' : 'Ottimo'}! Pausa di ${rest} secondi.` }]
        if (rest >= 20) cues.push({ at: rest - 10, say: 'Dieci secondi' })
        push({ kind: 'rest', duration: rest, item: i, set, side: 0, cues, exerciseEnd })
      }
    }
  })

  return { items: [...items], options, segments, total: clock }
}

/** Quanti secondi dura l'allenamento, a parole: "circa 24 minuti". */
export function describeDuration(totalSeconds: number): string {
  const min = Math.max(1, Math.round(totalSeconds / 60))
  return `circa ${min} ${plural(min, 'minuto', 'minuti')}`
}

/** Indice del tratto in corso al secondo `t`, oppure -1 se l'allenamento è finito. */
export function segmentIndexAt(tl: Timeline, t: number): number {
  if (t >= tl.total) return -1
  const at = Math.max(0, t)
  for (let i = tl.segments.length - 1; i >= 0; i--) if (tl.segments[i].start <= at) return i
  return 0
}

/** Il secondo in cui parte il tratto dopo quello in corso (la fine, se è l'ultimo): serve a "Salta" e "Sono pronto". */
export function nextSegmentStart(tl: Timeline, t: number): number {
  const i = segmentIndexAt(tl, t)
  if (i < 0) return tl.total
  const seg = tl.segments[i]
  return round1(seg.start + seg.duration)
}

/** Le frasi da dire tra `from` (incluso) e `to` (escluso), in ordine. */
export function cuesBetween(tl: Timeline, from: number, to: number): string[] {
  const out: string[] = []
  for (const seg of tl.segments) {
    if (seg.start >= to) break
    if (seg.start + seg.duration <= from) continue
    for (const cue of seg.cues) {
      const time = seg.start + cue.at
      if (time >= from && time < to) out.push(cue.say)
    }
  }
  return out
}

/** Frase finale, a allenamento concluso. */
export const FINISH_SAY = 'Allenamento completato! Ottimo lavoro.'

/** Quanto è stato fatto di ogni esercizio fino al secondo `t`. */
export interface Done {
  /** Ripetizioni fatte (tutte le serie, tutti i lati). */
  reps: number
  /** Secondi di lavoro vero (senza pause) per le serie fatte. */
  seconds: number
  /** Serie completate (con tutti i lati). */
  sets: number
}

export function progressAt(tl: Timeline, t: number): Done[] {
  const done: Done[] = tl.items.map(() => ({ reps: 0, seconds: 0, sets: 0 }))
  for (const seg of tl.segments) {
    if (seg.kind !== 'work' || t <= seg.start) continue
    const item = tl.items[seg.item]
    const elapsed = Math.min(seg.duration, t - seg.start)
    const complete = t >= seg.start + seg.duration
    done[seg.item].seconds += elapsed
    if (item.kind === 'reps') {
      // una ripetizione conta quando il numero è stato detto
      const reps = complete ? item.amount : seg.cues.filter((c) => c.at > 0 && c.at <= elapsed).length
      done[seg.item].reps += reps
    }
    const lastSide: 0 | 1 = item.perSide ? 1 : 0
    if (complete && seg.side === lastSide) done[seg.item].sets += 1
  }
  for (const d of done) d.seconds = Math.round(d.seconds)
  return done
}

/** Totale di serie dell'allenamento (tutte le serie di tutti gli esercizi). */
export function totalSets(items: readonly CoachItem[]): number {
  return items.reduce((n, it) => n + it.sets, 0)
}

/** Da quale esercizio e quale serie sono arrivato al secondo `t` (per "Serie 2 di 3"). */
export function whereAt(tl: Timeline, t: number): { segment: Segment; item: CoachItem; index: number } | null {
  const index = segmentIndexAt(tl, t)
  if (index < 0) return null
  const segment = tl.segments[index]
  return { segment, item: tl.items[segment.item], index }
}

/** La ripetizione in corso durante il lavoro al secondo `t` (0 prima del primo numero). */
export function currentRep(seg: Segment, t: number): number {
  if (seg.kind !== 'work' || seg.repSeconds === undefined) return 0
  const elapsed = t - seg.start
  return seg.cues.filter((c) => c.at > 0 && c.at <= elapsed).length
}
