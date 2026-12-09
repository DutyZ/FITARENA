import type { ExerciseInput, Side } from './common.ts'
import { LostTracker } from './common.ts'
import { RepCounter, type RepCounts, type RepPhase, type RepResult, type RepRules } from './RepCounter.ts'
import { TimeSmoother } from './smoothing.ts'

/** Valori istantanei (filtrati): servono per mostrarli a schermo e per regolare le soglie. */
export interface RepLive {
  side?: Side
  /** Angolo principale (gomito, ginocchio, ...). */
  angle: number
  /** Misure di forma (es. sag, pike, kneeIn): più alto = peggio. */
  metrics: Record<string, number>
  inPosition: boolean
}

export interface RepState {
  kind: 'reps'
  phase: RepPhase
  counts: RepCounts
  lastRep: RepResult | null
  /** null se in questo momento non si vede abbastanza del corpo. */
  live: RepLive | null
}

/** Cosa deve misurare, a ogni frame, un esercizio a ripetizioni. */
export interface RepMeasure {
  angle: number
  metrics: Record<string, number>
  inPosition: boolean
  side?: Side
}

/**
 * Parte comune degli esercizi a ripetizioni: filtra le misure, le passa al contatore e
 * gestisce i buchi nei dati. Ogni esercizio scrive solo `measure()`.
 */
export abstract class RepDetector {
  private readonly counter: RepCounter
  private readonly lost: LostTracker
  private readonly smoothingTauMs: number
  private angleSmoother: TimeSmoother
  private metricSmoothers = new Map<string, TimeSmoother>()
  private live: RepLive | null = null

  constructor(rules: RepRules, smoothingTauMs: number, lostToleranceMs: number) {
    this.counter = new RepCounter(rules)
    this.lost = new LostTracker(lostToleranceMs)
    this.smoothingTauMs = smoothingTauMs
    this.angleSmoother = new TimeSmoother(smoothingTauMs)
  }

  /** Misure grezze del frame, oppure null se i punti non sono affidabili. */
  protected abstract measure(input: ExerciseInput): RepMeasure | null

  /** Le sottoclassi la chiamano quando cambia il lato in uso: le misure precedenti non valgono più. */
  protected resetSmoothing() {
    this.angleSmoother.reset()
    this.metricSmoothers.clear()
  }

  get state(): RepState {
    return {
      kind: 'reps',
      phase: this.counter.phase,
      counts: this.counter.counts,
      lastRep: this.counter.lastRep,
      live: this.live,
    }
  }

  update(input: ExerciseInput): RepState {
    const t = input.timestamp
    const m = this.measure(input)

    if (!m) {
      this.live = null
      // buchi brevi (pochi frame) si ignorano; se dura, annullo la ripetizione in corso
      if (this.lost.miss(t)) this.counter.update({ t, angle: 0, inPosition: false })
      return this.state
    }
    this.lost.found()

    const angle = this.angleSmoother.push(m.angle, t)
    const metrics: Record<string, number> = {}
    for (const [name, value] of Object.entries(m.metrics)) {
      let smoother = this.metricSmoothers.get(name)
      if (!smoother) {
        smoother = new TimeSmoother(this.smoothingTauMs)
        this.metricSmoothers.set(name, smoother)
      }
      metrics[name] = smoother.push(value, t)
    }

    this.counter.update({ t, angle, metrics, inPosition: m.inPosition })
    this.live = { side: m.side, angle, metrics, inPosition: m.inPosition }
    return this.state
  }

  reset() {
    this.counter.reset()
    this.resetSmoothing()
    this.live = null
    this.lost.found()
  }
}
