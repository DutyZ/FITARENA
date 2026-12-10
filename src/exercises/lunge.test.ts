import { describe, expect, it } from 'vitest'
import { FRAME_MS, holdAt, makeLungePose, repAngles, TEST_LUNGE_CONFIG } from './simulate.ts'
import { LungeDetector } from './lunge.ts'
import type { RepState } from './RepDetector.ts'

/** Ogni frame ha un ginocchio sinistro e uno destro. */
function run(detector: LungeDetector, frames: [number, number][], opts: { visibility?: number } = {}): RepState {
  let state = detector.state
  frames.forEach(([l, r], i) => (state = detector.update(makeLungePose(l, r, { ...opts, t: i * FRAME_MS }))))
  return state
}

const standing = (n: number): [number, number][] => holdAt(175, n).map((a) => [a, a])
/** Un affondo con la gamba sinistra davanti (si piega fino a `bottom`) mentre la destra si piega poco. */
const lungeLeft = (bottom = 88): [number, number][] =>
  repAngles({ top: 175, bottom, steps: 22, hold: 4 }).map((l) => [l, 175 - (175 - l) * 0.6] as [number, number])
const lungeRight = (bottom = 88): [number, number][] => lungeLeft(bottom).map(([l, r]) => [r, l] as [number, number])
const newDetector = () => new LungeDetector(TEST_LUNGE_CONFIG)

describe('LungeDetector', () => {
  it('conta un affondo con la gamba sinistra davanti', () => {
    const s = run(newDetector(), [...standing(8), ...lungeLeft(), ...standing(4)])
    expect(s.counts).toEqual({ valid: 1, rejected: 0, total: 1 })
  })

  it('conta anche con la gamba destra davanti', () => {
    const s = run(newDetector(), [...standing(8), ...lungeRight(), ...standing(4)])
    expect(s.counts).toEqual({ valid: 1, rejected: 0, total: 1 })
  })

  it('affondi alternati: uno per gamba = 2 ripetizioni', () => {
    const s = run(newDetector(), [...standing(8), ...lungeLeft(), ...standing(6), ...lungeRight(), ...standing(4)])
    expect(s.counts).toEqual({ valid: 2, rejected: 0, total: 2 })
  })

  it('cinque affondi di fila', () => {
    const reps = Array.from({ length: 5 }, (_, i) => (i % 2 === 0 ? lungeLeft() : lungeRight()))
    const s = run(newDetector(), [...standing(8), ...reps.flatMap((r) => [...r, ...standing(3)])])
    expect(s.counts).toEqual({ valid: 5, rejected: 0, total: 5 })
  })

  it('poco profondo (ginocchio a 125°) = scartato con il motivo', () => {
    const s = run(newDetector(), [...standing(8), ...lungeLeft(125), ...standing(4)])
    expect(s.counts).toEqual({ valid: 0, rejected: 1, total: 1 })
    expect(s.lastRep?.errors).toEqual(['not-deep-squat'])
  })

  it('un piccolo piegamento (ginocchio a 160°) non è un tentativo', () => {
    const s = run(newDetector(), [...standing(8), ...lungeLeft(160), ...standing(4)])
    expect(s.counts.total).toBe(0)
  })

  it('senza persona visibile non conta nulla', () => {
    const s = run(newDetector(), [...standing(4), ...lungeLeft()], { visibility: 0.1 })
    expect(s.counts.total).toBe(0)
    expect(s.live).toBeNull()
  })

  it('misura il ginocchio più piegato', () => {
    const s = run(newDetector(), holdAt(0, 4).map(() => [100, 170] as [number, number]))
    expect(s.live?.angle).toBeCloseTo(100, 0)
    expect(s.live?.inPosition).toBe(true)
  })
})
