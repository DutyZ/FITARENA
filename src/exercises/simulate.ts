// Strumenti per i test: generano sequenze di angoli e pose finte.
import { SIDE_INDEX, type ExerciseInput, type Landmark } from './common.ts'
import type { PushupConfig } from './config.ts'
import { pushupRules } from './pushup.ts'
import type { RepCounter, RepResult, RepSample } from './RepCounter.ts'

/** Soglie FISSE per i test: così regolare config.ts non rompe i test sulla logica. */
export const TEST_CONFIG: PushupConfig = {
  elbow: { upMin: 160, downStart: 150, depthMax: 100, attemptBelow: 135, turnDelta: 15, stallMs: 800, stallEps: 1.5 },
  body: { maxSagDeg: 20, maxPikeDeg: 25 },
  position: { maxTiltDeg: 45, minVisibility: 0.5 },
  smoothing: { tauMs: 80 },
  tracking: { lostToleranceMs: 500, sideSwitchMargin: 0.15 },
}

/** Regole dei piegamenti con le soglie fisse dei test. */
export const TEST_RULES = pushupRules(TEST_CONFIG)

export const FRAME_MS = 33

const lerp = (a: number, b: number, k: number) => a + (b - a) * k

/** Angoli del gomito di una ripetizione: dall'alto al basso, una piccola sosta, e di nuovo in alto. */
export function repAngles(opts: { top?: number; bottom?: number; end?: number; steps?: number; hold?: number } = {}): number[] {
  const { top = 170, bottom = 85, steps = 18, hold = 3 } = opts
  const end = opts.end ?? top
  const out: number[] = []
  for (let i = 0; i < steps; i++) out.push(lerp(top, bottom, i / steps))
  for (let i = 0; i < hold; i++) out.push(bottom)
  for (let i = 1; i <= steps; i++) out.push(lerp(bottom, end, i / steps))
  return out
}

/** Braccia ferme in alto per `n` frame. */
export const holdAt = (angle: number, n: number): number[] => Array.from({ length: n }, () => angle)

export function toSamples(
  angles: number[],
  opts: { t0?: number; dt?: number; dev?: number; inPosition?: boolean } = {},
): RepSample[] {
  const { t0 = 0, dt = FRAME_MS, dev = 0, inPosition = true } = opts
  return angles.map((angle, i) => ({ t: t0 + i * dt, angle, metrics: { sag: dev, pike: -dev }, inPosition }))
}

/** Dà tutti i campioni alla macchina a stati e raccoglie le ripetizioni chiuse. */
export function feed(counter: RepCounter, samples: RepSample[]): RepResult[] {
  const results: RepResult[] = []
  for (const s of samples) {
    const r = counter.update(s)
    if (r) results.push(r)
  }
  return results
}

// ───────────── Pose finte per il rilevatore ─────────────

interface Vec {
  x: number
  y: number
  z: number
}

const BODY_LENGTH = 1.6 // m, spalla → caviglia
const BODY_TILT = (15 * Math.PI) / 180 // spalle un po' più alte delle caviglie, come in un vero piegamento
const UPPER_ARM = 0.28
const FOREARM = 0.26

function sidePoints(elbowDeg: number, bodyDevDeg: number): Record<'shoulder' | 'elbow' | 'wrist' | 'hip' | 'ankle', Vec> {
  // Piano laterale: x lungo il corpo (testa a destra), y verso il basso. Si vede di fianco.
  const d = { x: -Math.cos(BODY_TILT), y: Math.sin(BODY_TILT) } // dalla spalla ai piedi
  const n = { x: Math.sin(BODY_TILT), y: Math.cos(BODY_TILT) } // perpendicolare, verso il basso
  const shoulder = { x: 0, y: 0, z: 0 }
  const ankle = { x: BODY_LENGTH * d.x, y: BODY_LENGTH * d.y, z: 0 }
  // bacino a metà strada, spostato di h: scostamento totale = 2·atan(h / (L/2))
  const h = (BODY_LENGTH / 2) * Math.tan((Math.abs(bodyDevDeg) * Math.PI) / 360) * Math.sign(bodyDevDeg)
  const hip = { x: 0.5 * BODY_LENGTH * d.x + h * n.x, y: 0.5 * BODY_LENGTH * d.y + h * n.y, z: 0 }
  // braccio: dalla spalla in giù, avambraccio ruotato in modo che l'angolo al gomito sia quello voluto
  const elbow = { x: 0, y: UPPER_ARM, z: 0 }
  const th = (elbowDeg * Math.PI) / 180
  const wrist = { x: elbow.x + FOREARM * Math.sin(th), y: elbow.y - FOREARM * Math.cos(th), z: 0 }
  return { shoulder, elbow, wrist, hip, ankle }
}

const INDEX = {
  left: { shoulder: 11, elbow: 13, wrist: 15, hip: 23, ankle: 27 },
  right: { shoulder: 12, elbow: 14, wrist: 16, hip: 24, ankle: 28 },
}

const emptyLandmarks = (): Landmark[] => Array.from({ length: 33 }, () => ({ x: 0, y: 0, z: 0, visibility: 0 }))

/**
 * Una persona di fianco in posizione di piegamento.
 * `elbowDeg`: angolo del gomito; `bodyDevDeg`: > 0 bacino basso (schiena inarcata), < 0 bacino alto.
 */
export function makePose(
  elbowDeg: number,
  bodyDevDeg = 0,
  opts: { side?: 'left' | 'right'; facing?: 1 | -1; visibility?: number; t?: number } = {},
): ExerciseInput {
  const { side = 'right', facing = 1, visibility = 0.9, t = 0 } = opts
  const pts = sidePoints(elbowDeg, bodyDevDeg)
  const world = emptyLandmarks()
  const image = emptyLandmarks()
  for (const other of ['left', 'right'] as const) {
    for (const [name, idx] of Object.entries(INDEX[other])) {
      const p = pts[name as keyof typeof pts]
      const vis = other === side ? visibility : 0.1
      world[idx] = { x: p.x * facing, y: p.y, z: p.z, visibility: vis }
      image[idx] = { x: 0.5 + p.x * facing * 0.3, y: 0.4 + p.y * 0.3, z: 0, visibility: vis }
    }
  }
  return { landmarks: image, worldLandmarks: world, timestamp: t }
}

/** Una persona in piedi, di fronte alla telecamera: NON è in posizione di piegamento. */
export function makeStandingPose(t = 0): ExerciseInput {
  const image = emptyLandmarks()
  const world = emptyLandmarks()
  const set = (idx: number, x: number, y: number) => {
    image[idx] = { x: 0.5 + x * 0.3, y: 0.1 + y * 0.3, z: 0, visibility: 0.95 }
    world[idx] = { x, y, z: 0, visibility: 0.95 }
  }
  for (const side of ['left', 'right'] as const) {
    const i = INDEX[side]
    const dx = side === 'left' ? 0.18 : -0.18
    set(i.shoulder, dx, 0)
    set(i.elbow, dx, 0.3)
    set(i.wrist, dx, 0.55)
    set(i.hip, dx / 2, 0.55)
    set(i.ankle, dx / 2, 1.5)
  }
  return { landmarks: image, worldLandmarks: world, timestamp: t }
}

// ───────────── Squat ─────────────

import type { SquatConfig } from './config.ts'

export const TEST_SQUAT_CONFIG: SquatConfig = {
  knee: { upMin: 160, downStart: 150, depthMax: 100, attemptBelow: 130, turnDelta: 15, stallMs: 1000, stallEps: 1.5 },
  form: { maxKneeIn: 0.25 },
  position: { minBodyTiltDeg: 55, minAnkleSpanM: 0.08, minVisibility: 0.5 },
  smoothing: { tauMs: 80 },
  tracking: { lostToleranceMs: 500, sideSwitchMargin: 0.15 },
}

/**
 * Una persona vista di fronte che fa lo squat.
 * `kneeDeg`: angolo del ginocchio (180 = in piedi); `kneeRatio`: distanza tra le ginocchia / distanza
 * tra le caviglie (1 = ginocchia sopra i piedi, 0.6 = ginocchia che collassano).
 * `view: 'side'` = di fianco (le due gambe si sovrappongono); `lying`: sdraiata.
 */
export function makeSquatPose(
  kneeDeg: number,
  opts: { kneeRatio?: number; view?: 'front' | 'side'; lying?: boolean; hiddenSide?: 'left' | 'right'; t?: number } = {},
): ExerciseInput {
  const { kneeRatio = 1, view = 'front', lying = false, hiddenSide, t = 0 } = opts
  const L = 0.45 // coscia = stinco
  const half = (kneeDeg * Math.PI) / 360
  const d = 2 * L * Math.sin(half) // anca-caviglia
  const k = L * Math.cos(half) // quanto il ginocchio sporge in avanti
  const spread = view === 'front' ? 0.15 : 0 // metà distanza tra le gambe

  const image = emptyLandmarks()
  const world = emptyLandmarks()
  for (const side of ['left', 'right'] as const) {
    const sx = side === 'left' ? 1 : -1
    const pts = {
      shoulder: { x: sx * spread * 1.2, y: -d - 0.5, z: 0 },
      hip: { x: sx * spread, y: -d, z: 0 },
      knee: { x: sx * spread * kneeRatio, y: -d / 2, z: -k },
      ankle: { x: sx * spread, y: 0, z: 0 },
    }
    const vis = side === hiddenSide ? 0.1 : 0.9
    for (const [name, p] of Object.entries(pts)) {
      const idx = SIDE_INDEX[side][name as keyof typeof pts]
      // sdraiata = stessa persona ruotata di 90° attorno all'asse x (y → z)
      const w = lying ? { x: p.x, y: -p.z, z: p.y } : p
      world[idx] = { ...w, visibility: vis }
      image[idx] = { x: 0.5 + p.x * 0.5, y: 0.7 + p.y * 0.3, z: 0, visibility: vis }
    }
  }
  return { landmarks: image, worldLandmarks: world, timestamp: t }
}

// ───────────── Addominali ─────────────

import type { SitupConfig } from './config.ts'

export const TEST_SITUP_CONFIG: SitupConfig = {
  torso: { restMax: 15, startAbove: 22, attemptAbove: 28, liftMin: 40, turnDelta: 12, stallMs: 1200, stallEps: 1.5 },
  position: { maxLegTiltDeg: 60, minVisibility: 0.5 },
  smoothing: { tauMs: 80 },
  tracking: { lostToleranceMs: 500, sideSwitchMargin: 0.15 },
}

/**
 * Una persona sdraiata vista di fianco, con il busto sollevato di `liftDeg` gradi da terra
 * (0 = steso, 90 = seduta dritta). Piedi a terra, ginocchia piegate.
 * `standing`: invece è in piedi (gambe verticali), quindi NON in posizione.
 */
export function makeSitupPose(
  liftDeg: number,
  opts: { side?: 'left' | 'right'; facing?: 1 | -1; standing?: boolean; visibility?: number; t?: number } = {},
): ExerciseInput {
  const { side = 'right', facing = 1, standing = false, visibility = 0.9, t = 0 } = opts
  const lift = (liftDeg * Math.PI) / 180
  const TORSO = 0.5
  const hip = { x: 0, y: 0, z: 0 }
  // la testa è verso +x; l'anca è il perno attorno a cui si alza il busto
  const shoulder = { x: TORSO * Math.cos(lift), y: -TORSO * Math.sin(lift), z: 0 }
  const ankle = standing ? { x: 0, y: 0.9, z: 0 } : { x: -0.4, y: 0, z: 0 }
  const knee = standing ? { x: 0, y: 0.45, z: 0 } : { x: -0.22, y: -0.28, z: 0 }
  const pts = { shoulder, hip, knee, ankle }

  const image = emptyLandmarks()
  const world = emptyLandmarks()
  for (const other of ['left', 'right'] as const) {
    for (const [name, p] of Object.entries(pts)) {
      const idx = SIDE_INDEX[other][name as keyof typeof pts]
      const vis = other === side ? visibility : 0.1
      world[idx] = { x: p.x * facing, y: p.y, z: p.z, visibility: vis }
      image[idx] = { x: 0.5 + p.x * facing * 0.4, y: 0.6 + p.y * 0.4, z: 0, visibility: vis }
    }
  }
  return { landmarks: image, worldLandmarks: world, timestamp: t }
}

// ───────────── Plank ─────────────

import type { PlankConfig } from './config.ts'

export const TEST_PLANK_CONFIG: PlankConfig = {
  body: { maxSagDeg: 15, maxPikeDeg: 20 },
  position: { maxTiltDeg: 45, minVisibility: 0.5 },
  timer: { startDelayMs: 1000, graceMs: 600, penaltySec: 0, maxFrameGapMs: 250 },
  smoothing: { tauMs: 80 },
  tracking: { lostToleranceMs: 500, sideSwitchMargin: 0.15 },
}

/** Un tratto di plank: `ms` millisecondi con un certo scostamento del corpo, un campione ogni FRAME_MS. */
export interface Segment {
  ms: number
  /** Scostamento del corpo in gradi (> 0 bacino basso, < 0 bacino alto). */
  dev?: number
  /** false = non in posizione (es. in piedi). */
  inPosition?: boolean
}

export const seg = (ms: number, dev = 0, inPosition = true): Segment => ({ ms, dev, inPosition })

/** Trasforma i tratti in una sequenza di (t, dev, inPosition) con un campione ogni FRAME_MS. */
export function plankFrames(segments: Segment[], t0 = 0): { t: number; dev: number; inPosition: boolean }[] {
  const out: { t: number; dev: number; inPosition: boolean }[] = []
  let t = t0
  for (const s of segments) {
    const end = t + s.ms
    for (; t < end; t += FRAME_MS) out.push({ t, dev: s.dev ?? 0, inPosition: s.inPosition ?? true })
  }
  return out
}

// ───────────── Affondi ─────────────

import type { BridgeConfig, LungeConfig } from './config.ts'

export const TEST_LUNGE_CONFIG: LungeConfig = {
  knee: { upMin: 160, downStart: 150, depthMax: 105, attemptBelow: 130, turnDelta: 15, stallMs: 1200, stallEps: 1.5 },
  position: { minBodyTiltDeg: 55, minVisibility: 0.5 },
  smoothing: { tauMs: 80 },
  tracking: { lostToleranceMs: 600, sideSwitchMargin: 0.15 },
}

/** Una persona in piedi vista di fronte, con il ginocchio sinistro e destro piegati di angoli diversi. */
export function makeLungePose(leftKneeDeg: number, rightKneeDeg: number, opts: { visibility?: number; t?: number } = {}): ExerciseInput {
  const { visibility = 0.9, t = 0 } = opts
  const L = 0.45
  const image = emptyLandmarks()
  const world = emptyLandmarks()
  for (const side of ['left', 'right'] as const) {
    const sx = side === 'left' ? 1 : -1
    const kneeDeg = side === 'left' ? leftKneeDeg : rightKneeDeg
    const half = (kneeDeg * Math.PI) / 360
    const d = 2 * L * Math.sin(half)
    const k = L * Math.cos(half)
    const pts = {
      shoulder: { x: sx * 0.18, y: -d - 0.5, z: 0 },
      hip: { x: sx * 0.15, y: -d, z: 0 },
      knee: { x: sx * 0.15, y: -d / 2, z: -k },
      ankle: { x: sx * 0.15, y: 0, z: 0 },
    }
    for (const [name, p] of Object.entries(pts)) {
      const idx = SIDE_INDEX[side][name as keyof typeof pts]
      world[idx] = { ...p, visibility }
      image[idx] = { x: 0.5 + p.x * 0.5, y: 0.7 + p.y * 0.3, z: 0, visibility }
    }
  }
  return { landmarks: image, worldLandmarks: world, timestamp: t }
}

// ───────────── Ponte glutei ─────────────

export const TEST_BRIDGE_CONFIG: BridgeConfig = {
  hip: { restMax: 135, startAbove: 145, attemptAbove: 152, liftMin: 165, turnDelta: 8, stallMs: 1200, stallEps: 1.5 },
  position: { maxTiltDeg: 60, minVisibility: 0.5 },
  smoothing: { tauMs: 80 },
  tracking: { lostToleranceMs: 500, sideSwitchMargin: 0.15 },
}

/**
 * Una persona sdraiata di fianco con l'anca (spalla-anca-ginocchio) all'angolo dato:
 * ~120° = bacino a terra, ~175° = bacino alto, corpo in linea retta.
 * `standing`: invece è in piedi, quindi NON in posizione.
 */
export function makeBridgePose(hipDeg: number, opts: { standing?: boolean; visibility?: number; t?: number } = {}): ExerciseInput {
  const { standing = false, visibility = 0.9, t = 0 } = opts
  const a = (hipDeg * Math.PI) / 180
  const hip = { x: 0, y: 0, z: 0 }
  // la spalla è a sinistra, orizzontale; il ginocchio forma con essa l'angolo dell'anca (y verso il basso)
  const shoulder = standing ? { x: 0, y: -0.6, z: 0 } : { x: -0.5, y: 0, z: 0 }
  const knee = standing ? { x: 0, y: 0.45, z: 0 } : { x: -0.45 * Math.cos(a), y: -0.45 * Math.sin(a), z: 0 }
  const pts = { shoulder, hip, knee }

  const image = emptyLandmarks()
  const world = emptyLandmarks()
  for (const side of ['left', 'right'] as const) {
    for (const [name, p] of Object.entries(pts)) {
      const idx = SIDE_INDEX[side][name as keyof typeof pts]
      const vis = side === 'right' ? visibility : 0.1
      world[idx] = { ...p, visibility: vis }
      image[idx] = { x: 0.5 + p.x * 0.4, y: 0.6 + p.y * 0.4, z: 0, visibility: vis }
    }
  }
  return { landmarks: image, worldLandmarks: world, timestamp: t }
}
