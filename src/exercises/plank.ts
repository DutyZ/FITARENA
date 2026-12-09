import { bodyLine, LostTracker, SidePicker, worldOrImage, type ExerciseInput, type Side } from './common.ts'
import { PLANK_CONFIG, type PlankConfig } from './config.ts'
import { HoldTimer, type HoldStatus } from './HoldTimer.ts'
import { TimeSmoother } from './smoothing.ts'

export interface HoldLive {
  side: Side
  /** Scostamento del corpo dalla linea retta (filtrato): > 0 bacino basso, < 0 bacino alto. */
  deviation: number
  inPosition: boolean
}

export interface HoldState extends HoldStatus {
  kind: 'hold'
  /** null se in questo momento non si vede abbastanza del corpo. */
  live: HoldLive | null
}

/** Plank. Telecamera di fianco: il cronometro gira solo con spalla-anca-caviglia in linea. */
export class PlankDetector {
  private readonly cfg: PlankConfig
  private readonly timer: HoldTimer
  private readonly picker: SidePicker
  private readonly lost: LostTracker
  private readonly smoother: TimeSmoother
  private live: HoldLive | null = null

  constructor(cfg: PlankConfig = PLANK_CONFIG) {
    this.cfg = cfg
    this.timer = new HoldTimer(cfg)
    this.picker = new SidePicker(['shoulder', 'hip', 'ankle'], cfg.tracking.sideSwitchMargin, cfg.position.minVisibility)
    this.lost = new LostTracker(cfg.tracking.lostToleranceMs)
    this.smoother = new TimeSmoother(cfg.smoothing.tauMs)
  }

  get state(): HoldState {
    return { kind: 'hold', ...this.timer.status, live: this.live }
  }

  reset() {
    this.timer.reset()
    this.picker.reset()
    this.smoother.reset()
    this.lost.found()
    this.live = null
  }

  update(input: ExerciseInput): HoldState {
    const t = input.timestamp
    const m = this.measure(input)

    if (!m) {
      this.live = null
      // buchi brevi nei dati: il cronometro aspetta (senza accreditare tempo); se dura, si ferma
      if (this.lost.miss(t)) this.timer.update({ t, deviation: 0, inPosition: false })
      return this.state
    }
    this.lost.found()

    const deviation = this.smoother.push(m.deviation, t)
    this.timer.update({ t, deviation, inPosition: m.inPosition })
    this.live = { side: m.side, deviation, inPosition: m.inPosition }
    return this.state
  }

  private measure(input: ExerciseInput) {
    const { landmarks } = input
    const world = worldOrImage(input)
    if (!landmarks || !world) return null

    const picked = this.picker.pick(landmarks)
    if (!picked) return null
    if (picked.switched) this.smoother.reset()

    const line = bodyLine(world, landmarks, picked.side)
    if (!line) return null
    return {
      side: picked.side,
      deviation: line.deviation,
      inPosition: line.signKnown && line.tilt <= this.cfg.position.maxTiltDeg,
    }
  }
}
