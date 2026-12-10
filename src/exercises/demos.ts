// Esempi animati degli esercizi: un omino che esegue il movimento in loop. Niente video da scaricare: si
// disegna al volo. Ogni esempio è una successione di pose (spalla, anca, polso, caviglia); gomiti e ginocchia
// si calcolano da soli (cinematica inversa a due segmenti), così le braccia e le gambe non cambiano mai lunghezza.
import type { ExerciseId } from './registry.ts'

export type Pt = readonly [number, number]

export interface PoseKey {
  shoulder: Pt
  hip: Pt
  wrist: Pt
  ankle: Pt
  /** La seconda gamba (affondi, scalatore). */
  ankle2?: Pt
}

export interface Demo {
  id: string
  title: string
  /** Cosa guardare in questo movimento. */
  caption: string
  /** Lunghezze braccio (omero, avambraccio) e gamba (coscia, stinco). */
  arm: readonly [number, number]
  leg: readonly [number, number]
  /** Dove "punta" il gomito e il ginocchio: (1,0) = avanti, (-1,0) = indietro, (0,-1) = in alto, (0,1) = in basso. */
  elbowDir: Pt
  kneeDir: Pt
  knee2Dir?: Pt
  /** Le pose in sequenza: dall'ultima si torna alla prima. */
  frames: readonly PoseKey[]
  /** Durata di un giro completo (ms). */
  periodMs: number
}

export const VIEW = { width: 120, height: 70, floor: 63 } as const

export const DEMOS: Record<string, Demo> = {
  pushup: {
    id: 'pushup',
    title: 'Piegamenti',
    caption: 'Corpo in linea retta. Scendi finché i gomiti sono a circa 90°, poi risali a braccia tese.',
    arm: [9, 9],
    leg: [13, 13],
    elbowDir: [-1, 0],
    kneeDir: [0, 1],
    periodMs: 2600,
    frames: [
      { shoulder: [76, 42], hip: [50, 50], wrist: [78, 60], ankle: [26, 59] },
      { shoulder: [76, 56], hip: [50, 57], wrist: [78, 60], ankle: [26, 60] },
    ],
  },
  squat: {
    id: 'squat',
    title: 'Squat',
    caption: 'Siediti all’indietro con la schiena dritta; scendi finché le cosce sono quasi parallele al pavimento.',
    arm: [9, 9],
    leg: [13, 13],
    elbowDir: [0, 1],
    kneeDir: [1, 0],
    periodMs: 3000,
    frames: [
      { shoulder: [60, 12], hip: [60, 36], wrist: [74, 22], ankle: [60, 62] },
      { shoulder: [56, 27], hip: [44, 50], wrist: [76, 34], ankle: [60, 62] },
    ],
  },
  situp: {
    id: 'situp',
    title: 'Addominali',
    caption: 'Ginocchia piegate, piedi a terra. Solleva il busto senza tirarti il collo, poi scendi piano.',
    arm: [9, 9],
    leg: [13, 13],
    elbowDir: [0, -1],
    kneeDir: [0, -1],
    periodMs: 2800,
    frames: [
      { shoulder: [28, 60], hip: [54, 60], wrist: [24, 52], ankle: [72, 62] },
      { shoulder: [42, 36], hip: [54, 60], wrist: [38, 28], ankle: [72, 62] },
    ],
  },
  plank: {
    id: 'plank',
    title: 'Plank',
    caption: 'Sugli avambracci, corpo dritto dalla testa ai talloni: bacino né troppo alto né troppo basso. Respira.',
    arm: [14, 10],
    leg: [13, 13],
    elbowDir: [0, 1],
    kneeDir: [0, 1],
    periodMs: 3400,
    frames: [
      { shoulder: [76, 44], hip: [50, 46], wrist: [88, 60], ankle: [28, 59] },
      { shoulder: [76, 43], hip: [50, 45], wrist: [88, 60], ankle: [28, 59] },
    ],
  },
  lunge: {
    id: 'lunge',
    title: 'Affondi',
    caption: 'Fai un passo e scendi con il busto dritto: il ginocchio davanti arriva a circa 90°. Poi risali.',
    arm: [9, 9],
    leg: [13, 13],
    elbowDir: [0, 1],
    kneeDir: [1, 0],
    knee2Dir: [0, 1],
    periodMs: 3000,
    frames: [
      { shoulder: [60, 14], hip: [60, 38], wrist: [64, 30], ankle: [64, 62], ankle2: [56, 62] },
      { shoulder: [60, 28], hip: [60, 51], wrist: [64, 38], ankle: [80, 62], ankle2: [40, 62] },
    ],
  },
  bridge: {
    id: 'bridge',
    title: 'Ponte glutei',
    caption: 'Sdraiato, ginocchia piegate. Solleva il bacino fino ad avere spalle, anche e ginocchia in linea retta. Stringi i glutei.',
    arm: [9, 9],
    leg: [13, 13],
    elbowDir: [0, -1],
    kneeDir: [0, -1],
    periodMs: 2800,
    frames: [
      { shoulder: [30, 60], hip: [56, 59], wrist: [52, 61], ankle: [72, 62] },
      { shoulder: [30, 60], hip: [56, 42], wrist: [52, 61], ankle: [72, 62] },
    ],
  },
  pike: {
    id: 'pike',
    title: 'Piegamenti a V',
    caption: 'Bacino alto, corpo a "V" rovesciata. Piega i gomiti portando la testa verso terra, poi spingi.',
    arm: [9, 9],
    leg: [13, 13],
    elbowDir: [-1, 0],
    kneeDir: [0, 1],
    periodMs: 2800,
    frames: [
      { shoulder: [72, 40], hip: [52, 24], wrist: [84, 60], ankle: [30, 60] },
      { shoulder: [78, 54], hip: [52, 26], wrist: [84, 60], ankle: [30, 60] },
    ],
  },
  climber: {
    id: 'climber',
    title: 'Scalatore',
    caption: 'In posizione da piegamento, porta le ginocchia al petto alternandole, veloce e con il bacino basso.',
    arm: [9, 9],
    leg: [13, 13],
    elbowDir: [-1, 0],
    kneeDir: [0, 1],
    knee2Dir: [0, -1],
    periodMs: 1100,
    frames: [
      { shoulder: [76, 42], hip: [50, 50], wrist: [78, 60], ankle: [26, 59], ankle2: [62, 54] },
      { shoulder: [76, 42], hip: [50, 50], wrist: [78, 60], ankle: [62, 54], ankle2: [26, 59] },
    ],
  },
  superman: {
    id: 'superman',
    title: 'Superman',
    caption: 'A pancia in giù: solleva insieme braccia e gambe tese, fermati un secondo e scendi.',
    arm: [9, 9],
    leg: [13, 13],
    elbowDir: [0, -1],
    kneeDir: [0, -1],
    periodMs: 2800,
    frames: [
      { shoulder: [34, 58], hip: [58, 59], wrist: [20, 59], ankle: [82, 60] },
      { shoulder: [34, 50], hip: [58, 57], wrist: [18, 46], ankle: [84, 50] },
    ],
  },
  legraise: {
    id: 'legraise',
    title: 'Sollevamento gambe',
    caption: 'Sdraiato con la schiena a terra: porta le gambe tese in verticale e scendi piano, senza toccare terra.',
    arm: [9, 9],
    leg: [13, 13],
    elbowDir: [0, -1],
    kneeDir: [0, -1],
    periodMs: 3000,
    frames: [
      { shoulder: [28, 60], hip: [54, 60], wrist: [34, 62], ankle: [80, 58] },
      { shoulder: [28, 60], hip: [54, 60], wrist: [34, 62], ankle: [56, 34] },
    ],
  },
}

/** Quale esempio mostrare per ogni esercizio del catalogo (le varianti usano quello del movimento di base). */
export const DEMO_FOR_EXERCISE: Record<string, string> = {
  pushup: 'pushup',
  wide_pushup: 'pushup',
  diamond_pushup: 'pushup',
  decline_pushup: 'pushup',
  archer_pushup: 'pushup',
  pike_pushup: 'pike',
  squat: 'squat',
  sumo_squat: 'squat',
  pause_squat: 'squat',
  jump_squat: 'squat',
  reverse_lunge: 'lunge',
  bulgarian: 'lunge',
  situp: 'situp',
  v_up: 'situp',
  plank: 'plank',
  side_plank: 'plank',
  hollow_hold: 'plank',
  leg_raise: 'legraise',
  mountain_climber: 'climber',
  glute_bridge: 'bridge',
  single_leg_bridge: 'bridge',
  superman: 'superman',
  // esercizi che la telecamera conta (stesso id del riconoscimento)
  lunge: 'lunge',
  bridge: 'bridge',
}

/** L'esempio di un esercizio (per id del catalogo o per id dell'esempio stesso). */
export const demoFor = (exerciseId: string): Demo | null => DEMOS[DEMO_FOR_EXERCISE[exerciseId] ?? exerciseId] ?? null

// ───────────── Geometria ─────────────

const dist = (a: Pt, b: Pt) => Math.hypot(b[0] - a[0], b[1] - a[1])

/**
 * Il giunto (gomito o ginocchio) di un arto a due segmenti che va da `a` a `b`.
 * Se i punti sono troppo lontani l'arto si distende al massimo; tra le due soluzioni sceglie quella che "punta" in `dir`.
 */
export function joint(a: Pt, b: Pt, l1: number, l2: number, dir: Pt): Pt {
  const d = Math.min(l1 + l2 - 1e-6, Math.max(Math.abs(l1 - l2) + 1e-6, dist(a, b)))
  const ux = (b[0] - a[0]) / (dist(a, b) || 1)
  const uy = (b[1] - a[1]) / (dist(a, b) || 1)
  const along = (l1 * l1 - l2 * l2 + d * d) / (2 * d)
  const h = Math.sqrt(Math.max(0, l1 * l1 - along * along))
  const px = a[0] + ux * along
  const py = a[1] + uy * along
  const n: Pt = [-uy, ux]
  const c1: Pt = [px + n[0] * h, py + n[1] * h]
  const c2: Pt = [px - n[0] * h, py - n[1] * h]
  const score = (c: Pt) => (c[0] - px) * dir[0] + (c[1] - py) * dir[1]
  return score(c1) >= score(c2) ? c1 : c2
}

export interface Figure {
  head: Pt
  shoulder: Pt
  hip: Pt
  elbow: Pt
  wrist: Pt
  knee: Pt
  ankle: Pt
  knee2?: Pt
  ankle2?: Pt
}

const mix = (a: Pt, b: Pt, k: number): Pt => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k]

/** Le pose intermedie tra due fotogrammi (k da 0 a 1). */
export function blend(a: PoseKey, b: PoseKey, k: number): PoseKey {
  return {
    shoulder: mix(a.shoulder, b.shoulder, k),
    hip: mix(a.hip, b.hip, k),
    wrist: mix(a.wrist, b.wrist, k),
    ankle: mix(a.ankle, b.ankle, k),
    ankle2: a.ankle2 && b.ankle2 ? mix(a.ankle2, b.ankle2, k) : (a.ankle2 ?? b.ankle2),
  }
}

/** Il corpo completo di una pose (testa, gomito, ginocchio calcolati). */
export function figureOf(demo: Demo, pose: PoseKey): Figure {
  const [ax, ay] = [pose.shoulder[0] - pose.hip[0], pose.shoulder[1] - pose.hip[1]]
  const len = Math.hypot(ax, ay) || 1
  return {
    head: [pose.shoulder[0] + (ax / len) * 9, pose.shoulder[1] + (ay / len) * 9],
    shoulder: pose.shoulder,
    hip: pose.hip,
    wrist: pose.wrist,
    elbow: joint(pose.shoulder, pose.wrist, demo.arm[0], demo.arm[1], demo.elbowDir),
    ankle: pose.ankle,
    knee: joint(pose.hip, pose.ankle, demo.leg[0], demo.leg[1], demo.kneeDir),
    ankle2: pose.ankle2,
    knee2: pose.ankle2 ? joint(pose.hip, pose.ankle2, demo.leg[0], demo.leg[1], demo.knee2Dir ?? demo.kneeDir) : undefined,
  }
}

/** La pose all'istante `ms` (il movimento va e viene in modo morbido: rallenta ai due estremi). */
export function poseAt(demo: Demo, ms: number): PoseKey {
  const n = demo.frames.length
  const phase = (((ms % demo.periodMs) + demo.periodMs) % demo.periodMs) / demo.periodMs // 0..1
  const pos = phase * n
  const i = Math.floor(pos) % n
  const local = pos - Math.floor(pos)
  const eased = (1 - Math.cos(Math.PI * local)) / 2
  // ogni fotogramma passa al successivo; con 2 fotogrammi il giro è "andata e ritorno"
  const half = n === 2 ? (phase < 0.5 ? [demo.frames[0], demo.frames[1], phase * 2] : [demo.frames[1], demo.frames[0], (phase - 0.5) * 2]) : [demo.frames[i], demo.frames[(i + 1) % n], local]
  const k = n === 2 ? (1 - Math.cos(Math.PI * (half[2] as number))) / 2 : eased
  return blend(half[0] as PoseKey, half[1] as PoseKey, k)
}

/** Cerca su YouTube un video dell'esercizio (nessun video da ospitare: si apre il sito). */
export function videoSearchUrl(title: string): string {
  return `https://www.youtube.com/results?search_query=${encodeURIComponent(`${title} esecuzione corretta tutorial`)}`
}

/** Gli esercizi che la telecamera conta hanno tutti un esempio. */
export const CAMERA_EXERCISES: readonly ExerciseId[] = ['pushup', 'squat', 'situp', 'plank', 'lunge', 'bridge']
