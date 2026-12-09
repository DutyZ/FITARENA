import { bodyLine, SIDE_INDEX, SidePicker, worldOrImage, type ExerciseInput } from './common.ts'
import { PUSHUP_CONFIG, type PushupConfig } from './config.ts'
import { angleAt } from './geometry.ts'
import { RepDetector, type RepMeasure } from './RepDetector.ts'
import type { RepRules } from './RepCounter.ts'

export function pushupRules(cfg: PushupConfig): RepRules {
  return {
    thresholds: cfg.elbow,
    depthError: 'not-deep-enough',
    extensionError: 'not-extended',
    checks: [
      { metric: 'sag', limit: cfg.body.maxSagDeg, error: 'back-arched' },
      { metric: 'pike', limit: cfg.body.maxPikeDeg, error: 'hips-high' },
    ],
  }
}

/**
 * Piegamenti. Telecamera di fianco: si guarda il lato del corpo più visibile.
 * Angolo principale: gomito. Forma: scostamento spalla-anca-caviglia (sag = bacino basso, pike = alto).
 */
export class PushupDetector extends RepDetector {
  private readonly cfg: PushupConfig
  private readonly picker: SidePicker

  constructor(cfg: PushupConfig = PUSHUP_CONFIG) {
    super(pushupRules(cfg), cfg.smoothing.tauMs, cfg.tracking.lostToleranceMs)
    this.cfg = cfg
    this.picker = new SidePicker(
      ['shoulder', 'elbow', 'wrist', 'hip', 'ankle'],
      cfg.tracking.sideSwitchMargin,
      cfg.position.minVisibility,
    )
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
    if (picked.switched) this.resetSmoothing() // le misure precedenti riguardavano un altro braccio
    const p = SIDE_INDEX[picked.side]

    const elbow = angleAt(world[p.shoulder], world[p.elbow], world[p.wrist])
    const line = bodyLine(world, landmarks, picked.side)
    if (!Number.isFinite(elbow) || !line) return null

    return {
      side: picked.side,
      angle: elbow,
      metrics: { sag: line.deviation, pike: -line.deviation },
      // Se spalla e caviglia sono sulla stessa verticale il segno è indefinito: non è una posizione di piegamento
      inPosition: line.signKnown && line.tilt <= this.cfg.position.maxTiltDeg,
    }
  }
}
