import { describe, expect, it } from 'vitest'
import { angleAt, hipSide, tiltFromHorizontal } from './geometry.ts'
import type { ExerciseInput } from './common.ts'
import type { RepState } from './RepDetector.ts'
import { PushupDetector } from './pushup.ts'
import { FRAME_MS, holdAt, makePose, makeStandingPose, repAngles, TEST_CONFIG } from './simulate.ts'
import { TimeSmoother } from './smoothing.ts'

describe('geometry', () => {
  it('angleAt: 90° e 180°', () => {
    expect(angleAt({ x: 1, y: 0 }, { x: 0, y: 0 }, { x: 0, y: 1 })).toBeCloseTo(90)
    expect(angleAt({ x: -1, y: 0 }, { x: 0, y: 0 }, { x: 1, y: 0 })).toBeCloseTo(180)
  })

  it('angleAt: funziona in 3D e non produce NaN per errori di arrotondamento', () => {
    expect(angleAt({ x: 1, y: 1, z: 1 }, { x: 0, y: 0, z: 0 }, { x: -1, y: -1, z: -1 })).toBeCloseTo(180)
    expect(angleAt({ x: 0.1, y: 0.3, z: 0 }, { x: 0.2, y: 0.6, z: 0 }, { x: 0.3, y: 0.9, z: 0 })).not.toBeNaN()
  })

  it('angleAt: NaN se due punti coincidono', () => {
    expect(angleAt({ x: 0, y: 0 }, { x: 0, y: 0 }, { x: 1, y: 1 })).toBeNaN()
  })

  it('hipSide: segno positivo se il bacino è più in basso della linea spalla-caviglia', () => {
    const shoulder = { x: 0.8, y: 0.4 }
    const ankle = { x: 0.2, y: 0.55 }
    const mid = { x: 0.5, y: 0.475 }
    expect(hipSide(shoulder, { ...mid, y: mid.y + 0.05 }, ankle)).toBeGreaterThan(0)
    expect(hipSide(shoulder, { ...mid, y: mid.y - 0.05 }, ankle)).toBeLessThan(0)
    // vale anche se la persona guarda dall'altra parte
    expect(hipSide(ankle, { ...mid, y: mid.y + 0.05 }, shoulder)).toBeGreaterThan(0)
  })

  it('tiltFromHorizontal: 0° orizzontale, 90° in piedi', () => {
    expect(tiltFromHorizontal({ x: 0, y: 0, z: 0 }, { x: 1, y: 0, z: 0 })).toBeCloseTo(0)
    expect(tiltFromHorizontal({ x: 0, y: 0, z: 0 }, { x: 0, y: 1, z: 0 })).toBeCloseTo(90)
    expect(tiltFromHorizontal({ x: 0, y: 0, z: 0 }, { x: 1, y: 1, z: 0 })).toBeCloseTo(45)
  })
})

describe('TimeSmoother', () => {
  it('il primo valore passa invariato', () => {
    expect(new TimeSmoother(80).push(120, 0)).toBe(120)
  })

  it('converge al valore reale dopo un salto', () => {
    const s = new TimeSmoother(80)
    s.push(100, 0)
    let v = 0
    for (let i = 1; i <= 30; i++) v = s.push(160, i * FRAME_MS)
    expect(v).toBeGreaterThan(159)
  })

  it('riduce il tremolio', () => {
    const noise = [4, -3, 5, -4, 3, -5, 4, -2, 5, -4, 3, -3]
    const s = new TimeSmoother(80)
    const raw: number[] = []
    const smooth: number[] = []
    noise.forEach((n, i) => {
      raw.push(120 + n)
      smooth.push(s.push(120 + n, i * FRAME_MS))
    })
    const spread = (a: number[]) => Math.max(...a.slice(3)) - Math.min(...a.slice(3))
    expect(spread(smooth)).toBeLessThan(spread(raw) * 0.6)
  })

  it('a parità di tempo il risultato non dipende dal frame rate', () => {
    const run = (dt: number) => {
      const s = new TimeSmoother(80)
      s.push(100, 0)
      let v = 0
      for (let t = dt; t <= 160; t += dt) v = s.push(160, t)
      return v
    }
    // entrambi finiscono a t = 160 ms: 10 frame da 16 ms contro 4 frame da 40 ms
    expect(Math.abs(run(16) - run(40))).toBeLessThan(0.01)
  })

  it('tau = 0 disattiva il filtro', () => {
    const s = new TimeSmoother(0)
    s.push(100, 0)
    expect(s.push(160, 33)).toBe(160)
  })
})

// ───────────── PushupDetector: dai landmark alle ripetizioni ─────────────

/** Gomiti e corpo → pose → rilevatore; restituisce lo stato finale. */
function run(
  detector: PushupDetector,
  elbows: number[],
  opts: { dev?: number | ((i: number) => number); t0?: number; pose?: Parameters<typeof makePose>[2]; noise?: number[] } = {},
): RepState {
  const { t0 = 0, noise } = opts
  let state = detector.state
  elbows.forEach((elbow, i) => {
    const dev = typeof opts.dev === 'function' ? opts.dev(i) : (opts.dev ?? 0)
    const n = noise ? noise[i % noise.length] : 0
    state = detector.update(makePose(elbow + n, dev + n / 2, { ...opts.pose, t: t0 + i * FRAME_MS }))
  })
  return state
}

const sessionOf = (...parts: number[][]) => parts.flat()
const goodRep = () => repAngles({ top: 172, bottom: 80 })

describe('PushupDetector', () => {
  it('con una pose perfetta misura gli angoli giusti', () => {
    const d = new PushupDetector(TEST_CONFIG)
    const s = run(d, holdAt(150, 3), { dev: 0 })
    expect(s.live?.angle).toBeCloseTo(150, 0)
    expect(s.live?.metrics.sag).toBeCloseTo(0, 0)
    expect(s.live?.inPosition).toBe(true)
    const s2 = run(new PushupDetector(TEST_CONFIG), holdAt(120, 3), { dev: 30 })
    expect(s2.live?.metrics.sag).toBeCloseTo(30, 0)
    const s3 = run(new PushupDetector(TEST_CONFIG), holdAt(120, 3), { dev: -30 })
    expect(s3.live?.metrics.pike).toBeCloseTo(30, 0)
  })

  it('conta le ripetizioni valide', () => {
    const d = new PushupDetector(TEST_CONFIG)
    const s = run(d, sessionOf(holdAt(172, 8), goodRep(), goodRep(), goodRep(), holdAt(172, 5)))
    expect(s.counts).toEqual({ valid: 3, rejected: 0, total: 3 })
  })

  it('funziona anche con la persona rivolta dall’altra parte e con il lato sinistro', () => {
    for (const pose of [{ facing: -1 as const }, { side: 'left' as const }, { side: 'left' as const, facing: -1 as const }]) {
      const d = new PushupDetector(TEST_CONFIG)
      const s = run(d, sessionOf(holdAt(172, 8), goodRep(), holdAt(172, 3)), { pose })
      expect(s.counts, JSON.stringify(pose)).toEqual({ valid: 1, rejected: 0, total: 1 })
    }
  })

  it('scarta e spiega: non sei sceso abbastanza', () => {
    const d = new PushupDetector(TEST_CONFIG)
    const s = run(d, sessionOf(holdAt(172, 8), repAngles({ top: 172, bottom: 120 }), holdAt(172, 3)))
    expect(s.counts).toEqual({ valid: 0, rejected: 1, total: 1 })
    expect(s.lastRep?.errors).toEqual(['not-deep-enough'])
  })

  it('scarta e spiega: schiena troppo inarcata (bacino che cede)', () => {
    const d = new PushupDetector(TEST_CONFIG)
    const s = run(d, sessionOf(holdAt(172, 8), goodRep(), holdAt(172, 3)), { dev: 32 })
    expect(s.lastRep?.errors).toEqual(['back-arched'])
  })

  it('scarta e spiega: bacino troppo alto', () => {
    const d = new PushupDetector(TEST_CONFIG)
    const s = run(d, sessionOf(holdAt(172, 8), goodRep(), holdAt(172, 3)), { dev: -35 })
    expect(s.lastRep?.errors).toEqual(['hips-high'])
  })

  it('scarta e spiega: braccia non estese', () => {
    const d = new PushupDetector(TEST_CONFIG)
    const s = run(d, sessionOf(holdAt(172, 8), repAngles({ top: 172, bottom: 80, end: 140 }), holdAt(140, 40)))
    expect(s.lastRep?.errors).toEqual(['not-extended'])
    expect(s.counts.rejected).toBe(1)
  })

  it('esempio dell’app: 12 fatti, 10 validi', () => {
    const d = new PushupDetector(TEST_CONFIG)
    const bottoms = [80, 82, 125, 79, 81, 83, 118, 80, 78, 84, 80, 82]
    const reps = bottoms.map((bottom) => repAngles({ top: 172, bottom }))
    const s = run(d, sessionOf(holdAt(172, 8), ...reps, holdAt(172, 3)))
    expect(s.counts).toEqual({ valid: 10, rejected: 2, total: 12 })
  })

  it('con il tremolio dei landmark conta comunque una ripetizione sola e senza falsi', () => {
    const noise = [3, -2, 4, -3, 2, -4, 3, -1, 4, -3, 2, -2, 3]
    const d = new PushupDetector(TEST_CONFIG)
    // 2 secondi fermo in alto con rumore: nessuna ripetizione fantasma
    const idle = run(d, holdAt(170, 60), { noise })
    expect(idle.counts.total).toBe(0)
    const s = run(d, sessionOf(goodRep(), holdAt(170, 10)), { noise, t0: 60 * FRAME_MS })
    expect(s.counts).toEqual({ valid: 1, rejected: 0, total: 1 })
  })

  it('una persona in piedi non conta mai nulla', () => {
    const d = new PushupDetector(TEST_CONFIG)
    let state = d.state
    for (let i = 0; i < 60; i++) state = d.update(makeStandingPose(i * FRAME_MS))
    expect(state.live?.inPosition).toBe(false)
    expect(state.counts.total).toBe(0)
  })

  it('senza persona non succede nulla e non si rompe', () => {
    const d = new PushupDetector(TEST_CONFIG)
    const s = d.update({ landmarks: null, worldLandmarks: null, timestamp: 0 })
    expect(s.live).toBeNull()
    expect(s.counts.total).toBe(0)
  })

  it('un buco breve (200 ms) nei dati non annulla la ripetizione', () => {
    const d = new PushupDetector(TEST_CONFIG)
    const angles = sessionOf(holdAt(172, 8), goodRep(), holdAt(172, 3))
    let t = 0
    let state = d.state
    angles.forEach((elbow, i) => {
      if (i === 8 + 14) {
        // a metà discesa la persona sparisce per ~200 ms
        for (let k = 0; k < 6; k++, t += FRAME_MS) {
          state = d.update({ landmarks: null, worldLandmarks: null, timestamp: t })
        }
      }
      state = d.update(makePose(elbow, 0, { t }))
      t += FRAME_MS
    })
    expect(state.counts).toEqual({ valid: 1, rejected: 0, total: 1 })
  })

  it('una scomparsa lunga (1 s) annulla la ripetizione in corso, senza contarla', () => {
    const d = new PushupDetector(TEST_CONFIG)
    const down = sessionOf(holdAt(172, 8), goodRep().slice(0, 18))
    run(d, down)
    let t = down.length * FRAME_MS
    for (let k = 0; k < 30; k++, t += FRAME_MS) {
      d.update({ landmarks: null, worldLandmarks: null, timestamp: t })
    }
    expect(d.state.phase).toBe('waiting')
    expect(d.state.counts.total).toBe(0)
  })

  it('punti poco visibili vengono trattati come "non si vede"', () => {
    const d = new PushupDetector(TEST_CONFIG)
    const hidden: ExerciseInput = makePose(100, 0, { visibility: 0.2, t: 0 })
    expect(d.update(hidden).live).toBeNull()
  })

  it('reset riparte da zero', () => {
    const d = new PushupDetector(TEST_CONFIG)
    run(d, sessionOf(holdAt(172, 8), goodRep(), holdAt(172, 3)))
    expect(d.state.counts.total).toBe(1)
    d.reset()
    expect(d.state).toMatchObject({ phase: 'waiting', counts: { valid: 0, rejected: 0, total: 0 }, lastRep: null, live: null })
  })
})
