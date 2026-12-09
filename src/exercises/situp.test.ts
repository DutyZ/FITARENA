import { describe, expect, it } from 'vitest'
import { SITUP_CONFIG } from './config.ts'
import type { RepState } from './RepDetector.ts'
import { FRAME_MS, holdAt, makeSitupPose, repAngles, TEST_SITUP_CONFIG } from './simulate.ts'
import { SitupDetector, situpRules } from './situp.ts'

type PoseOpts = Parameters<typeof makeSitupPose>[1]

/** Una pose per ogni valore di sollevamento del busto (gradi da terra). */
function run(detector: SitupDetector, lifts: number[], opts: { pose?: PoseOpts; noise?: number[]; t0?: number } = {}): RepState {
  const { t0 = 0, noise } = opts
  let state = detector.state
  lifts.forEach((lift, i) => {
    const n = noise ? noise[i % noise.length] : 0
    state = detector.update(makeSitupPose(Math.max(0, lift + n), { ...opts.pose, t: t0 + i * FRAME_MS }))
  })
  return state
}

const session = (...parts: number[][]) => parts.flat()
const REST = 4
/** Un addominale: da steso (4°) fino a `peak` gradi di sollevamento e di nuovo giù. */
const rep = (peak: number, end = REST, start = REST) => repAngles({ top: start, bottom: peak, end, steps: 20, hold: 3 })
const newDetector = () => new SitupDetector(TEST_SITUP_CONFIG)

describe('situpRules — conversione delle soglie', () => {
  it('trasforma i gradi di sollevamento in angoli dalla verticale', () => {
    const { thresholds } = situpRules(TEST_SITUP_CONFIG)
    expect(thresholds.upMin).toBe(75) // 90 - restMax(15)
    expect(thresholds.downStart).toBe(68) // 90 - startAbove(22)
    expect(thresholds.attemptBelow).toBe(62) // 90 - attemptAbove(28)
    expect(thresholds.depthMax).toBe(50) // 90 - liftMin(40)
  })
})

describe('SitupDetector — misure', () => {
  it('legge il sollevamento del busto', () => {
    const s = run(newDetector(), holdAt(35, 4))
    expect(s.live?.metrics.lift).toBeCloseTo(35, 0)
    expect(s.live?.angle).toBeCloseTo(55, 0)
    expect(s.live?.inPosition).toBe(true)
  })
})

describe('SitupDetector — ripetizioni valide', () => {
  it('conta un sit-up completo (busto a 65°)', () => {
    const s = run(newDetector(), session(holdAt(REST, 8), rep(65), holdAt(REST, 4)))
    expect(s.counts).toEqual({ valid: 1, rejected: 0, total: 1 })
  })

  it('conta un crunch (busto a 45°, oltre la soglia di 40°)', () => {
    const s = run(newDetector(), session(holdAt(REST, 8), rep(45), holdAt(REST, 4)))
    expect(s.counts).toEqual({ valid: 1, rejected: 0, total: 1 })
  })

  it('conta dieci addominali di fila', () => {
    const reps = Array.from({ length: 10 }, () => rep(60))
    const s = run(newDetector(), session(holdAt(REST, 8), ...reps, holdAt(REST, 4)))
    expect(s.counts).toEqual({ valid: 10, rejected: 0, total: 10 })
  })

  it('funziona da entrambi i lati e con la persona rivolta dall’altra parte', () => {
    for (const pose of [{ facing: -1 as const }, { side: 'left' as const }, { side: 'left' as const, facing: -1 as const }]) {
      const s = run(newDetector(), session(holdAt(REST, 8), rep(60), holdAt(REST, 4)), { pose })
      expect(s.counts, JSON.stringify(pose)).toEqual({ valid: 1, rejected: 0, total: 1 })
    }
  })

  it('attraversa le fasi waiting → up → down → rising → up', () => {
    const d = newDetector()
    const phases = [d.state.phase]
    session(holdAt(REST, 6), rep(60), holdAt(REST, 4)).forEach((lift, i) => {
      d.update(makeSitupPose(lift, { t: i * FRAME_MS }))
      if (phases[phases.length - 1] !== d.state.phase) phases.push(d.state.phase)
    })
    expect(phases).toEqual(['waiting', 'up', 'down', 'rising', 'up'])
  })
})

describe('SitupDetector — ripetizioni scartate', () => {
  it('non ti sei sollevato abbastanza (busto a 32°, sotto la soglia di 40°)', () => {
    const s = run(newDetector(), session(holdAt(REST, 8), rep(32), holdAt(REST, 4)))
    expect(s.counts).toEqual({ valid: 0, rejected: 1, total: 1 })
    expect(s.lastRep?.errors).toEqual(['not-raised'])
  })

  it('non sei tornato giù: si abbassa solo fino a 30° e resta lì', () => {
    const s = run(newDetector(), session(holdAt(REST, 8), rep(65, 30), holdAt(30, 100)))
    expect(s.lastRep?.errors).toEqual(['not-lowered'])
    expect(s.counts.rejected).toBe(1)
  })

  it('non sei tornato giù e riparti subito: la prima è scartata, la seconda è valida', () => {
    const s = run(newDetector(), session(holdAt(REST, 8), rep(65, 32), rep(65, REST, 32), holdAt(REST, 4)))
    // la seconda parte da 32° (senza essere tornato giù), ma poi torna del tutto a terra
    expect(s.counts).toEqual({ valid: 1, rejected: 1, total: 2 })
    expect(s.lastRep?.valid).toBe(true)
  })

  it('esempio: 8 fatti, 6 validi', () => {
    const peaks = [60, 62, 30, 58, 65, 33, 61, 59]
    const reps = peaks.map((p) => rep(p))
    const s = run(newDetector(), session(holdAt(REST, 8), ...reps, holdAt(REST, 4)))
    expect(s.counts).toEqual({ valid: 6, rejected: 2, total: 8 })
  })
})

describe('SitupDetector — cosa NON deve contare', () => {
  it('un piccolo movimento (busto fino a 20°) è un tremolio, non una ripetizione', () => {
    const s = run(newDetector(), session(holdAt(REST, 8), rep(20), holdAt(REST, 4)))
    expect(s.counts.total).toBe(0)
  })

  it('una persona in piedi non conta nulla', () => {
    const s = run(newDetector(), session(holdAt(REST, 8), rep(60), holdAt(REST, 4)), { pose: { standing: true } })
    expect(s.live?.inPosition).toBe(false)
    expect(s.counts.total).toBe(0)
  })

  it('con il tremolio dei landmark, da fermo non nascono ripetizioni e poi ne conta una sola', () => {
    const noise = [2, -3, 3, -2, 3, -3, 2, -1, 3, -2]
    const d = newDetector()
    const idle = run(d, holdAt(REST + 3, 60), { noise })
    expect(idle.counts.total).toBe(0)
    const s = run(d, session(rep(62), holdAt(REST + 3, 10)), { noise, t0: 60 * FRAME_MS })
    expect(s.counts).toEqual({ valid: 1, rejected: 0, total: 1 })
  })

  it('senza persona, o con punti poco visibili, non succede nulla', () => {
    const d = newDetector()
    expect(d.update({ landmarks: null, worldLandmarks: null, timestamp: 0 }).live).toBeNull()
    expect(d.update(makeSitupPose(30, { visibility: 0.2, t: 40 })).live).toBeNull()
  })

  it('reset riparte da zero', () => {
    const d = newDetector()
    run(d, session(holdAt(REST, 8), rep(60), holdAt(REST, 4)))
    expect(d.state.counts.total).toBe(1)
    d.reset()
    expect(d.state).toMatchObject({ phase: 'waiting', counts: { total: 0 }, lastRep: null, live: null })
  })
})

describe('SITUP_CONFIG — soglie di default', () => {
  it('sono coerenti: restMax < startAbove < attemptAbove < liftMin', () => {
    const t = SITUP_CONFIG.torso
    expect(t.restMax).toBeLessThan(t.startAbove)
    expect(t.startAbove).toBeLessThan(t.attemptAbove)
    expect(t.attemptAbove).toBeLessThan(t.liftMin)
    expect(t.liftMin).toBeLessThanOrEqual(90)
  })
})
