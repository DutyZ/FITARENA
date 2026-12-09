import { describe, expect, it } from 'vitest'
import type { ExerciseInput } from './common.ts'
import { SQUAT_CONFIG } from './config.ts'
import type { RepState } from './RepDetector.ts'
import { FRAME_MS, holdAt, makeSquatPose, repAngles, TEST_SQUAT_CONFIG } from './simulate.ts'
import { SquatDetector } from './squat.ts'

type PoseOpts = Parameters<typeof makeSquatPose>[1]

/** Una pose per ogni angolo del ginocchio; `ratio` può cambiare nel tempo (ginocchia che cedono). */
function run(
  detector: SquatDetector,
  knees: number[],
  opts: { ratio?: number | ((i: number) => number); pose?: PoseOpts; t0?: number } = {},
): RepState {
  const { t0 = 0 } = opts
  let state = detector.state
  knees.forEach((knee, i) => {
    const kneeRatio = typeof opts.ratio === 'function' ? opts.ratio(i) : (opts.ratio ?? 1)
    state = detector.update(makeSquatPose(knee, { ...opts.pose, kneeRatio, t: t0 + i * FRAME_MS }))
  })
  return state
}

const session = (...parts: number[][]) => parts.flat()
const goodSquat = () => repAngles({ top: 172, bottom: 82, steps: 24, hold: 4 })
const newDetector = () => new SquatDetector(TEST_SQUAT_CONFIG)

describe('SquatDetector — misure', () => {
  it('legge l’angolo del ginocchio e le ginocchia sopra i piedi', () => {
    const s = run(newDetector(), holdAt(120, 4))
    expect(s.live?.angle).toBeCloseTo(120, 0)
    expect(s.live?.inPosition).toBe(true)
    expect(s.live?.metrics.kneeIn).toBeCloseTo(0, 1)
  })

  it('misura le ginocchia che si stringono (rapporto 0,6 → kneeIn 0,4)', () => {
    const s = run(newDetector(), holdAt(120, 4), { ratio: 0.6 })
    expect(s.live?.metrics.kneeIn).toBeCloseTo(0.4, 1)
  })
})

describe('SquatDetector — ripetizioni valide', () => {
  it('conta uno squat completo', () => {
    const s = run(newDetector(), session(holdAt(175, 8), goodSquat(), holdAt(175, 4)))
    expect(s.counts).toEqual({ valid: 1, rejected: 0, total: 1 })
    expect(s.lastRep?.valid).toBe(true)
  })

  it('conta cinque squat di fila', () => {
    const reps = Array.from({ length: 5 }, goodSquat)
    const s = run(newDetector(), session(holdAt(175, 8), ...reps, holdAt(175, 4)))
    expect(s.counts).toEqual({ valid: 5, rejected: 0, total: 5 })
  })

  it('profondità appena sufficiente (ginocchio a 95°) e ritorno quasi completo (165°)', () => {
    // (le soglie esatte sono verificate sul contatore, dove non c'è il filtro che ritarda i valori)
    const s = run(newDetector(), session(holdAt(175, 8), repAngles({ top: 175, bottom: 95, end: 165, steps: 24 }), holdAt(165, 4)))
    expect(s.counts).toEqual({ valid: 1, rejected: 0, total: 1 })
  })

  it('con la telecamera di fianco conta lo stesso e non inventa errori alle ginocchia', () => {
    const s = run(newDetector(), session(holdAt(175, 8), goodSquat(), holdAt(175, 4)), { pose: { view: 'side' } })
    expect(s.counts).toEqual({ valid: 1, rejected: 0, total: 1 })
    expect(s.live?.metrics.kneeIn).toBeUndefined()
  })

  it('con una sola gamba visibile conta comunque (ma senza controllo delle ginocchia)', () => {
    const s = run(newDetector(), session(holdAt(175, 8), goodSquat(), holdAt(175, 4)), { pose: { hiddenSide: 'right' } })
    expect(s.counts).toEqual({ valid: 1, rejected: 0, total: 1 })
    expect(s.live?.metrics.kneeIn).toBeUndefined()
  })
})

describe('SquatDetector — ripetizioni scartate', () => {
  it('non scende abbastanza (ginocchio fermo a 120°)', () => {
    const s = run(newDetector(), session(holdAt(175, 8), repAngles({ top: 175, bottom: 120, steps: 24 }), holdAt(175, 4)))
    expect(s.counts).toEqual({ valid: 0, rejected: 1, total: 1 })
    expect(s.lastRep?.errors).toEqual(['not-deep-squat'])
  })

  it('subito sopra la soglia (101°) è scartato', () => {
    const s = run(newDetector(), session(holdAt(175, 8), repAngles({ top: 175, bottom: 101, steps: 24 }), holdAt(175, 4)))
    expect(s.lastRep?.errors).toEqual(['not-deep-squat'])
  })

  it('le ginocchia collassano verso l’interno solo in fondo', () => {
    // il rapporto scende da 1 a 0,55 man mano che si scende
    const knees = session(holdAt(175, 8), goodSquat(), holdAt(175, 4))
    const s = run(newDetector(), knees, { ratio: (i) => (knees[i] < 120 ? 0.55 : 0.95) })
    expect(s.counts).toEqual({ valid: 0, rejected: 1, total: 1 })
    expect(s.lastRep?.errors).toEqual(['knees-in'])
  })

  it('ginocchia leggermente strette ma entro la tolleranza (rapporto 0,8) → valido', () => {
    const s = run(newDetector(), session(holdAt(175, 8), goodSquat(), holdAt(175, 4)), { ratio: 0.8 })
    expect(s.counts).toEqual({ valid: 1, rejected: 0, total: 1 })
  })

  it('un singolo frame sballato non scarta lo squat, un cedimento prolungato sì', () => {
    const knees = session(holdAt(175, 8), goodSquat(), holdAt(175, 4))
    const blip = run(newDetector(), knees, { ratio: (i) => (i === 25 ? 0.6 : 0.95) })
    expect(blip.counts.valid).toBe(1)
    const sustained = run(newDetector(), knees, { ratio: (i) => (i >= 22 && i < 30 ? 0.4 : 0.95) })
    expect(sustained.lastRep?.errors).toEqual(['knees-in'])
  })

  it('non è tornato in piedi: risale solo a 140° e si ferma', () => {
    const s = run(newDetector(), session(holdAt(175, 8), repAngles({ top: 175, bottom: 82, end: 140, steps: 24 }), holdAt(140, 50)))
    expect(s.lastRep?.errors).toEqual(['not-stood-up'])
    expect(s.counts.rejected).toBe(1)
  })

  it('più errori insieme: poco profondo e ginocchia dentro', () => {
    const s = run(newDetector(), session(holdAt(175, 8), repAngles({ top: 175, bottom: 118, steps: 24 }), holdAt(175, 4)), {
      ratio: 0.5,
    })
    expect(s.lastRep?.errors).toEqual(['not-deep-squat', 'knees-in'])
  })

  it('esempio: 6 squat, 2 sbagliati → 6 fatti, 4 validi', () => {
    const bottoms = [82, 85, 125, 80, 118, 84]
    const reps = bottoms.map((bottom) => repAngles({ top: 175, bottom, steps: 24 }))
    const s = run(newDetector(), session(holdAt(175, 8), ...reps, holdAt(175, 4)))
    expect(s.counts).toEqual({ valid: 4, rejected: 2, total: 6 })
  })
})

describe('SquatDetector — cosa NON deve contare', () => {
  it('una piccola flessione (tremolio) delle gambe in piedi', () => {
    const s = run(newDetector(), session(holdAt(175, 8), repAngles({ top: 175, bottom: 148, steps: 12 }), holdAt(175, 4)))
    expect(s.counts.total).toBe(0)
  })

  it('una persona sdraiata (corpo orizzontale) non conta nulla', () => {
    const s = run(newDetector(), session(holdAt(175, 8), goodSquat(), holdAt(175, 4)), { pose: { lying: true } })
    expect(s.live?.inPosition).toBe(false)
    expect(s.counts.total).toBe(0)
  })

  it('senza persona non succede nulla', () => {
    const d = newDetector()
    const s = d.update({ landmarks: null, worldLandmarks: null, timestamp: 0 } satisfies ExerciseInput)
    expect(s.live).toBeNull()
    expect(s.counts.total).toBe(0)
  })

  it('punti poco visibili = non si vede', () => {
    const d = newDetector()
    const input = makeSquatPose(100)
    for (const l of input.landmarks!) l.visibility = 0.2
    expect(d.update(input).live).toBeNull()
  })

  it('reset riparte da zero', () => {
    const d = newDetector()
    run(d, session(holdAt(175, 8), goodSquat(), holdAt(175, 4)))
    expect(d.state.counts.total).toBe(1)
    d.reset()
    expect(d.state).toMatchObject({ phase: 'waiting', counts: { total: 0 }, lastRep: null, live: null })
  })
})

describe('SQUAT_CONFIG — soglie di default', () => {
  it('sono coerenti: depthMax < attemptBelow < downStart < upMin', () => {
    const { knee } = SQUAT_CONFIG
    expect(knee.depthMax).toBeLessThan(knee.attemptBelow)
    expect(knee.attemptBelow).toBeLessThan(knee.downStart)
    expect(knee.downStart).toBeLessThan(knee.upMin)
    expect(SQUAT_CONFIG.form.maxKneeIn).toBeGreaterThan(0)
    expect(SQUAT_CONFIG.form.maxKneeIn).toBeLessThan(1)
  })
})
