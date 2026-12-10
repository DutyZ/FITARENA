import { SIDE_INDEX, SidePicker, worldOrImage, type ExerciseInput } from './common.ts'
import { BRIDGE_CONFIG, type BridgeConfig } from './config.ts'
import { angleAt, tiltFromHorizontal } from './geometry.ts'
import type { RepRules } from './RepCounter.ts'
import { RepDetector, type RepMeasure } from './RepDetector.ts'

/**
 * Il contatore lavora su un angolo "grande a riposo, piccolo in alto". Per il ponte si usa
 * 180 - angolo dell'anca (180° = corpo in linea retta → 0). Le soglie in "gradi dell'anca" vengono convertite.
 */
export function bridgeRules(cfg: BridgeConfig): RepRules {
  const h = cfg.hip
  return {
    thresholds: {
      upMin: 180 - h.restMax,
      downStart: 180 - h.startAbove,
      depthMax: 180 - h.liftMin,
      attemptBelow: 180 - h.attemptAbove,
      turnDelta: h.turnDelta,
      stallMs: h.stallMs,
      stallEps: h.stallEps,
    },
    depthError: 'not-raised',
    extensionError: 'not-lowered',
    checks: [],
  }
}

/** Ponte glutei. Telecamera di fianco, persona sdraiata. Angolo principale: anca (spalla-anca-ginocchio). */
export class BridgeDetector extends RepDetector {
  private readonly cfg: BridgeConfig
  private readonly picker: SidePicker

  constructor(cfg: BridgeConfig = BRIDGE_CONFIG) {
    super(bridgeRules(cfg), cfg.smoothing.tauMs, cfg.tracking.lostToleranceMs)
    this.cfg = cfg
    this.picker = new SidePicker(['shoulder', 'hip', 'knee'], cfg.tracking.sideSwitchMargin, cfg.position.minVisibility)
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

    const hip = angleAt(world[p.shoulder], world[p.hip], world[p.knee])
    const tilt = tiltFromHorizontal(world[p.shoulder], world[p.knee])
    if (!Number.isFinite(hip) || !Number.isFinite(tilt)) return null

    return {
      side: picked.side,
      angle: 180 - hip,
      metrics: { hip },
      inPosition: tilt <= this.cfg.position.maxTiltDeg,
    }
  }
}
