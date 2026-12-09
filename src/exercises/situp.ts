import { SIDE_INDEX, SidePicker, worldOrImage, type ExerciseInput } from './common.ts'
import { SITUP_CONFIG, type SitupConfig } from './config.ts'
import { tiltFromHorizontal } from './geometry.ts'
import type { RepRules } from './RepCounter.ts'
import { RepDetector, type RepMeasure } from './RepDetector.ts'

/**
 * Il contatore lavora su un angolo "grande a riposo, piccolo in alto". Per gli addominali si usa
 * l'inclinazione del busto rispetto alla VERTICALE (90° = steso, 0° = seduto dritto), cioè
 * 90 - sollevamento. Qui le soglie in "gradi di sollevamento" vengono convertite.
 */
export function situpRules(cfg: SitupConfig): RepRules {
  const t = cfg.torso
  return {
    thresholds: {
      upMin: 90 - t.restMax,
      downStart: 90 - t.startAbove,
      depthMax: 90 - t.liftMin,
      attemptBelow: 90 - t.attemptAbove,
      turnDelta: t.turnDelta,
      stallMs: t.stallMs,
      stallEps: t.stallEps,
    },
    depthError: 'not-raised',
    extensionError: 'not-lowered',
    checks: [],
  }
}

/** Addominali. Telecamera di fianco. Angolo principale: inclinazione del busto dalla verticale. */
export class SitupDetector extends RepDetector {
  private readonly cfg: SitupConfig
  private readonly picker: SidePicker

  constructor(cfg: SitupConfig = SITUP_CONFIG) {
    super(situpRules(cfg), cfg.smoothing.tauMs, cfg.tracking.lostToleranceMs)
    this.cfg = cfg
    this.picker = new SidePicker(['shoulder', 'hip', 'ankle'], cfg.tracking.sideSwitchMargin, cfg.position.minVisibility)
  }

  override reset() {
    super.reset()
    this.picker.reset()
  }

  protected measure(input: ExerciseInput): RepMeasure | null {
    const { landmarks } = input
    const world = worldOrImage(input)
    if (!landmarks || !world) return null

    const picked = this.picker.pick(landmarks)
    if (!picked) return null
    if (picked.switched) this.resetSmoothing()
    const p = SIDE_INDEX[picked.side]

    const lift = tiltFromHorizontal(world[p.hip], world[p.shoulder]) // 0 = steso, 90 = seduto dritto
    const legTilt = tiltFromHorizontal(world[p.hip], world[p.ankle])
    if (!Number.isFinite(lift) || !Number.isFinite(legTilt)) return null

    return {
      side: picked.side,
      angle: 90 - lift,
      metrics: { lift },
      inPosition: legTilt <= this.cfg.position.maxLegTiltDeg,
    }
  }
}
