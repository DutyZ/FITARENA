import { SIDE_INDEX, worldOrImage, type ExerciseInput, type Landmark, type Side } from './common.ts'
import { LUNGE_CONFIG, type LungeConfig } from './config.ts'
import { angleAt, tiltFromHorizontal } from './geometry.ts'
import type { RepRules } from './RepCounter.ts'
import { RepDetector, type RepMeasure } from './RepDetector.ts'

export function lungeRules(cfg: LungeConfig): RepRules {
  return {
    thresholds: cfg.knee,
    depthError: 'not-deep-squat',
    extensionError: 'not-stood-up',
    checks: [],
  }
}

const SIDES: readonly Side[] = ['left', 'right']

/**
 * Affondi. Angolo principale: il ginocchio PIÙ piegato tra le due gambe (quella davanti).
 * In piedi entrambe le gambe sono tese (angolo grande); nell'affondo una scende sotto ~100°.
 */
export class LungeDetector extends RepDetector {
  private readonly cfg: LungeConfig

  constructor(cfg: LungeConfig = LUNGE_CONFIG) {
    super(lungeRules(cfg), cfg.smoothing.tauMs, cfg.tracking.lostToleranceMs)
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

    const tilts = usable.map((s) => {
      const p = SIDE_INDEX[s]
      return tiltFromHorizontal(world[p.ankle], world[p.shoulder])
    })
    const tilt = tilts.reduce((a, b) => a + b, 0) / tilts.length

    return {
      angle: Math.min(...kneeAngles),
      metrics: {},
      inPosition: tilt >= this.cfg.position.minBodyTiltDeg,
    }
  }

  private isUsable(landmarks: Landmark[], side: Side): boolean {
    const p = SIDE_INDEX[side]
    return [p.shoulder, p.hip, p.knee, p.ankle].every((i) => (landmarks[i]?.visibility ?? 0) >= this.cfg.position.minVisibility)
  }
}
