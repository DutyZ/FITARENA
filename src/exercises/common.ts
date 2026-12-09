import { angleAt, hipSide, tiltFromHorizontal } from './geometry.ts'

/** Forma minima di un landmark: coincide con quelli di MediaPipe, ma qui non dipendiamo da lui. */
export interface Landmark {
  x: number
  y: number
  z: number
  visibility?: number
}

/** Quello che serve a ogni frame (è un sottoinsieme di PoseFrame di src/pose). */
export interface ExerciseInput {
  /** Punti normalizzati sull'immagine (x, y in 0..1, y verso il basso). */
  landmarks: Landmark[] | null
  /** Punti in metri, centrati sulle anche (più adatti per gli angoli). */
  worldLandmarks: Landmark[] | null
  /** Tempo in ms. */
  timestamp: number
}

export type Side = 'left' | 'right'

export type JointName = 'shoulder' | 'elbow' | 'wrist' | 'hip' | 'knee' | 'ankle'

/** Indici dei punti di MediaPipe Pose per ciascun lato del corpo. */
export const SIDE_INDEX: Record<Side, Record<JointName, number>> = {
  left: { shoulder: 11, elbow: 13, wrist: 15, hip: 23, knee: 25, ankle: 27 },
  right: { shoulder: 12, elbow: 14, wrist: 16, hip: 24, knee: 26, ankle: 28 },
}

/** Il punto world se esiste (angoli in metri, in 3D), altrimenti quello dell'immagine. */
export function worldOrImage(input: ExerciseInput): Landmark[] | null {
  return input.worldLandmarks ?? input.landmarks
}

// ───────────── Persona che sparisce ─────────────

/** Tollera i buchi brevi nei dati: dice quando la persona manca da abbastanza tempo da annullare tutto. */
export class LostTracker {
  private since: number | null = null
  private readonly toleranceMs: number

  constructor(toleranceMs: number) {
    this.toleranceMs = toleranceMs
  }

  /** Chiamalo a ogni frame senza dati validi. True = manca da troppo tempo. */
  miss(t: number): boolean {
    this.since ??= t
    return t - this.since >= this.toleranceMs
  }

  /** Chiamalo quando i dati tornano. */
  found() {
    this.since = null
  }
}

// ───────────── Scelta del lato del corpo ─────────────

/** Sceglie il lato più visibile; cambia solo con un margine netto (niente sfarfallio). */
export class SidePicker {
  private current: Side | null = null
  private readonly margin: number
  private readonly minVisibility: number
  private readonly joints: readonly JointName[]

  constructor(joints: readonly JointName[], margin: number, minVisibility: number) {
    this.joints = joints
    this.margin = margin
    this.minVisibility = minVisibility
  }

  reset() {
    this.current = null
  }

  /** Il lato da usare, oppure null se i punti necessari non sono abbastanza visibili. */
  pick(landmarks: Landmark[]): { side: Side; switched: boolean } | null {
    const score = (side: Side) => {
      const vis = this.joints.map((j) => landmarks[SIDE_INDEX[side][j]]?.visibility ?? 0)
      return { mean: vis.reduce((a, b) => a + b, 0) / vis.length, min: Math.min(...vis) }
    }
    const left = score('left')
    const right = score('right')
    const best: Side = left.mean >= right.mean ? 'left' : 'right'

    let chosen: Side = best
    if (this.current && this.current !== best) {
      const cur = this.current === 'left' ? left : right
      const other = best === 'left' ? left : right
      if (other.mean - cur.mean < this.margin) chosen = this.current
    }

    if ((chosen === 'left' ? left : right).min < this.minVisibility) return null

    const switched = this.current !== chosen
    this.current = chosen
    return { side: chosen, switched }
  }
}

// ───────────── Allineamento spalla-anca-caviglia ─────────────

export interface BodyLine {
  /** Scostamento dalla retta spalla-caviglia, in gradi: > 0 bacino basso, < 0 bacino alto. */
  deviation: number
  /** Inclinazione della linea spalla-caviglia rispetto all'orizzontale (0 = steso, 90 = in piedi). */
  tilt: number
  /** false se non si capisce da che parte è il bacino (spalla e caviglia sulla stessa verticale). */
  signKnown: boolean
}

/** Misura quanto il corpo è in linea retta (piegamenti, plank). null se i punti sono degeneri. */
export function bodyLine(world: Landmark[], image: Landmark[], side: Side): BodyLine | null {
  const p = SIDE_INDEX[side]
  const hipAngle = angleAt(world[p.shoulder], world[p.hip], world[p.ankle])
  if (!Number.isFinite(hipAngle)) return null

  const sign = hipSide(image[p.shoulder], image[p.hip], image[p.ankle])
  const signKnown = Number.isFinite(sign)
  const magnitude = 180 - hipAngle
  return {
    deviation: signKnown && sign < 0 ? -magnitude : magnitude,
    tilt: tiltFromHorizontal(world[p.shoulder], world[p.ankle]),
    signKnown,
  }
}
