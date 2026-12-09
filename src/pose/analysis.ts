import type { NormalizedLandmark } from '@mediapipe/tasks-vision'
import { LM } from './landmarks.ts'

// ───────────── Inquadratura ─────────────

export type BodyPart = 'head' | 'shoulders' | 'hips' | 'knees' | 'ankles'

const REQUIRED_PARTS: Record<BodyPart, number[]> = {
  head: [LM.NOSE],
  shoulders: [LM.LEFT_SHOULDER, LM.RIGHT_SHOULDER],
  hips: [LM.LEFT_HIP, LM.RIGHT_HIP],
  knees: [LM.LEFT_KNEE, LM.RIGHT_KNEE],
  ankles: [LM.LEFT_ANKLE, LM.RIGHT_ANKLE],
}

/** Un punto conta come "visto" solo se il modello è abbastanza sicuro E cade dentro l'immagine. */
const MIN_VISIBILITY = 0.5
const EDGE_MARGIN = 0.01

export type FramingState = 'no-person' | 'partial' | 'full'

export interface Framing {
  state: FramingState
  /** Parti del corpo non visibili (vuoto se il corpo è intero). */
  missing: BodyPart[]
}

export function evaluateFraming(landmarks: NormalizedLandmark[] | null): Framing {
  const allParts = Object.keys(REQUIRED_PARTS) as BodyPart[]
  if (!landmarks || landmarks.length === 0) {
    return { state: 'no-person', missing: allParts }
  }

  const missing = allParts.filter((part) =>
    REQUIRED_PARTS[part].some((i) => {
      const p = landmarks[i]
      if (!p) return true
      const inside =
        p.x >= EDGE_MARGIN && p.x <= 1 - EDGE_MARGIN && p.y >= EDGE_MARGIN && p.y <= 1 - EDGE_MARGIN
      return !inside || (p.visibility ?? 0) < MIN_VISIBILITY
    }),
  )

  if (missing.length === 0) return { state: 'full', missing }
  if (missing.length === allParts.length) return { state: 'no-person', missing }
  return { state: 'partial', missing }
}

// ───────────── Luce ─────────────

export type LightState = 'unknown' | 'dark' | 'ok' | 'bright'

/** Luminosità media dell'immagine (0 = nero, 255 = bianco). */
export const DARK_BELOW = 55
export const BRIGHT_ABOVE = 215
/** Margine di isteresi: evita che l'indicatore sfarfalli vicino alla soglia. */
const HYSTERESIS = 8

export function classifyLight(brightness: number, previous: LightState): LightState {
  const darkLimit = previous === 'dark' ? DARK_BELOW + HYSTERESIS : DARK_BELOW
  const brightLimit = previous === 'bright' ? BRIGHT_ABOVE - HYSTERESIS : BRIGHT_ABOVE
  if (brightness < darkLimit) return 'dark'
  if (brightness > brightLimit) return 'bright'
  return 'ok'
}

/** Misura la luminosità media del video su una miniatura (costa pochissimo). */
export class BrightnessMeter {
  private readonly ctx: CanvasRenderingContext2D
  private static readonly W = 32
  private static readonly H = 32

  constructor() {
    const canvas = document.createElement('canvas')
    canvas.width = BrightnessMeter.W
    canvas.height = BrightnessMeter.H
    this.ctx = canvas.getContext('2d', { willReadFrequently: true })!
  }

  measure(video: HTMLVideoElement): number {
    const { W, H } = BrightnessMeter
    this.ctx.drawImage(video, 0, 0, W, H)
    const { data } = this.ctx.getImageData(0, 0, W, H)
    let sum = 0
    for (let i = 0; i < data.length; i += 4) {
      sum += 0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2]
    }
    return sum / (W * H)
  }
}

// ───────────── Risultato complessivo ─────────────

export interface Analysis {
  framing: Framing
  light: LightState
  /** Luminosità media misurata (0-255), null finché non c'è la prima misura. */
  brightness: number | null
  /** true quando corpo intero + luce buona: si può iniziare a contare. */
  ready: boolean
}

export function buildAnalysis(
  framing: Framing,
  light: LightState,
  brightness: number | null,
): Analysis {
  return { framing, light, brightness, ready: framing.state === 'full' && light === 'ok' }
}

/** Impressione digitale per capire se due analisi sono "uguali" (ignora la luminosità esatta). */
export function analysisKey(a: Analysis): string {
  return `${a.framing.state}|${a.framing.missing.join(',')}|${a.light}`
}

/**
 * Evita il "lampeggio": un nuovo valore viene accettato solo dopo che si ripete
 * per N frame consecutivi.
 */
export class Stabilizer<T> {
  private current: T | null = null
  private candidate: T | null = null
  private candidateKey = ''
  private currentKey = ''
  private count = 0
  private readonly needed: number
  private readonly keyOf: (v: T) => string

  constructor(needed: number, keyOf: (v: T) => string) {
    this.needed = needed
    this.keyOf = keyOf
  }

  push(value: T): T {
    const key = this.keyOf(value)
    if (this.current === null) {
      this.current = value
      this.currentKey = key
      return value
    }
    if (key === this.currentKey) {
      // stesso stato: aggiorno i dati (es. luminosità) e azzero il candidato
      this.current = value
      this.candidate = null
      this.candidateKey = ''
      this.count = 0
      return value
    }
    if (key === this.candidateKey) {
      this.count++
    } else {
      this.candidate = value
      this.candidateKey = key
      this.count = 1
    }
    if (this.count >= this.needed && this.candidate !== null) {
      this.current = this.candidate
      this.currentKey = this.candidateKey
      this.candidate = null
      this.candidateKey = ''
      this.count = 0
    }
    return this.current
  }
}
