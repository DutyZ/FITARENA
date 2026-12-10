import { describe, expect, it } from 'vitest'
import { BridgeDetector } from './bridge.ts'
import type { RepState } from './RepDetector.ts'
import { FRAME_MS, holdAt, makeBridgePose, repAngles, TEST_BRIDGE_CONFIG } from './simulate.ts'

function run(detector: BridgeDetector, hips: number[], opts: { standing?: boolean } = {}): RepState {
  let state = detector.state
  hips.forEach((h, i) => (state = detector.update(makeBridgePose(h, { ...opts, t: i * FRAME_MS }))))
  return state
}

const rest = (n: number) => holdAt(118, n)
/** Dal bacino a terra (118°) al bacino alto (`top`) e ritorno. */
const bridge = (top = 175, end = 118) => repAngles({ top: 118, bottom: top, end, steps: 24, hold: 4 })
const newDetector = () => new BridgeDetector(TEST_BRIDGE_CONFIG)

describe('BridgeDetector', () => {
  it('legge l’angolo dell’anca e riconosce la posizione sdraiata', () => {
    const s = run(newDetector(), holdAt(140, 4))
    expect(s.live?.metrics.hip).toBeCloseTo(140, 0)
    expect(s.live?.inPosition).toBe(true)
  })

  it('conta un ponte completo', () => {
    const s = run(newDetector(), [...rest(8), ...bridge(), ...rest(4)])
    expect(s.counts).toEqual({ valid: 1, rejected: 0, total: 1 })
  })

  it('conta cinque ponti di fila', () => {
    const reps = Array.from({ length: 5 }, () => [...bridge(), ...rest(3)])
    const s = run(newDetector(), [...rest(8), ...reps.flat()])
    expect(s.counts).toEqual({ valid: 5, rejected: 0, total: 5 })
  })

  it('bacino sollevato troppo poco (anca a 155°) = scartato: "non ti sei sollevato abbastanza"', () => {
    const s = run(newDetector(), [...rest(8), ...bridge(155), ...rest(4)])
    expect(s.counts).toEqual({ valid: 0, rejected: 1, total: 1 })
    expect(s.lastRep?.errors).toEqual(['not-raised'])
  })

  it('un movimento minimo (anca a 140°) non è un tentativo', () => {
    const s = run(newDetector(), [...rest(8), ...bridge(140), ...rest(4)])
    expect(s.counts.total).toBe(0)
  })

  it('in piedi non conta nulla', () => {
    const s = run(newDetector(), [...holdAt(120, 4), ...bridge(), ...rest(4)], { standing: true })
    expect(s.counts.total).toBe(0)
    expect(s.live?.inPosition).toBe(false)
  })

  it('azzerando i contatori si riparte da zero', () => {
    const d = newDetector()
    run(d, [...rest(8), ...bridge(), ...rest(4)])
    d.reset()
    expect(d.state.counts).toEqual({ valid: 0, rejected: 0, total: 0 })
  })
})
