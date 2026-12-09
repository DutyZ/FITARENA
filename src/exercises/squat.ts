import { SIDE_INDEX, worldOrImage, type ExerciseInput, type Landmark, type Side } from './common.ts'
import { SQUAT_CONFIG, type SquatConfig } from './config.ts'
import { angleAt, distance, tiltFromHorizontal } from './geometry.ts'
import type { RepRules } from './RepCounter.ts'
import { RepDetector, type RepMeasure } from './RepDetector.ts'

export function squatRules(cfg: SquatConfig): RepRules {
  return {
    thresholds: cfg.knee,
    depthError: 'not-deep-squat',
    extensionError: 'not-stood-up',
    checks: [{ metric: 'kneeIn', limit: cfg.form.maxKneeIn, error: 'knees-in' }],
  }
}

const SIDES: readonly Side[] = ['left', 'right']

/**
 * Squat. Angolo principale: ginocchio (media delle gambe visibili).
 * Forma: kneeIn = quanto le ginocchia si stringono rispetto alle caviglie (serve la vista frontale).
 */
export class SquatDetector extends RepDetector {
  private readonly cfg: SquatConfig

  constructor(cfg: SquatConfig = SQUAT_CONFIG) {
    super(squatRules(cfg), cfg.smoothing.tauMs, cfg.tracking.lostToleranceMs)
    this.cfg = cfg
  }

  protected measure(input: ExerciseInput): RepMeasure | null {
    const { landmarks } = input
    const world = worldOrImage(input)
    if (!landmarks || !world) return null

    const usable = SIDES.filter((side) => this.isUsable(landmarks, side))
    if (usable.length === 0) return null

    const kneeAngles = usable.map((s) => {
      const p = SIDE_INDEX[s]
      return angleAt(world[p.hip], world[p.knee], world[p.ankle])
    })
    if (kneeAngles.some((a) => !Number.isFinite(a))) return null
    const angle = kneeAngles.reduce((a, b) => a + b, 0) / kneeAngles.length

    const tilts = usable.map((s) => {
      const p = SIDE_INDEX[s]
      return tiltFromHorizontal(world[p.ankle], world[p.shoulder])
    })
    const tilt = tilts.reduce((a, b) => a + b, 0) / tilts.length

    return {
      angle,
      metrics: this.kneeMetrics(world, usable),
      inPosition: tilt >= this.cfg.position.minBodyTiltDeg,
    }
  }

  private isUsable(landmarks: Landmark[], side: Side): boolean {
    const p = SIDE_INDEX[side]
    return [p.shoulder, p.hip, p.knee, p.ankle].every(
      (i) => (landmarks[i]?.visibility ?? 0) >= this.cfg.position.minVisibility,
    )
  }

  /** Ginocchia che collassano: serve vedere entrambe le gambe e i piedi abbastanza distanti. */
  private kneeMetrics(world: Landmark[], usable: Side[]): Record<string, number> {
    if (usable.length < 2) return {}
    const L = SIDE_INDEX.left
    const R = SIDE_INDEX.right
    const ankleSpan = distance(world[L.ankle], world[R.ankle])
    if (!(ankleSpan >= this.cfg.position.minAnkleSpanM)) return {}
    const kneeSpan = distance(world[L.knee], world[R.knee])
    return { kneeIn: 1 - kneeSpan / ankleSpan }
  }
}
