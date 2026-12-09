import type { PlankConfig } from './config.ts'

/**
 * Fasi del cronometro:
 *  - waiting: non in posizione (o corpo non in linea prima di partire)
 *  - arming:  in linea, si aspetta `startDelayMs` prima di far partire il cronometro
 *  - holding: il cronometro gira
 *  - paused:  in posizione ma con il corpo non in linea: il cronometro è fermo
 */
export type HoldPhase = 'waiting' | 'arming' | 'holding' | 'paused'

/** Errore di postura in corso. */
export type HoldFault = 'back-arched' | 'hips-high'

export interface HoldSample {
  t: number
  /** Scostamento del corpo dalla linea retta (gradi): > 0 bacino basso, < 0 bacino alto. */
  deviation: number
  /** La persona è in posizione di plank (corpo quasi orizzontale, punti visibili). */
  inPosition: boolean
}

export interface HoldStatus {
  phase: HoldPhase
  /** Secondi validi: solo il tempo con il corpo in linea, meno le eventuali penalità. */
  seconds: number
  /** Secondi passati in posizione ma con il corpo non in linea (cronometro fermo). */
  lostSeconds: number
  /** Quante volte il corpo ha ceduto abbastanza a lungo da fermare il cronometro. */
  faults: number
  /** Errore di postura attivo in questo momento, null se il corpo è in linea. */
  fault: HoldFault | null
  /** Ultimo cedimento che ha fermato il cronometro. */
  lastFault: HoldFault | null
}

type HoldRules = Pick<PlankConfig, 'body' | 'timer'>

/**
 * Cronometro del plank. Come RepCounter, riceve solo numeri (tempo, scostamento, posizione):
 * si testa con sequenze simulate, senza telecamera.
 */
export class HoldTimer {
  private readonly rules: HoldRules

  private phase: HoldPhase = 'waiting'
  private holdMs = 0
  private lostMs = 0
  private faults = 0
  private fault: HoldFault | null = null
  private lastFault: HoldFault | null = null

  private lastT: number | null = null
  private armedSince = 0
  private misalignedSince: number | null = null

  constructor(rules: HoldRules) {
    this.rules = rules
  }

  get status(): HoldStatus {
    const { penaltySec } = this.rules.timer
    return {
      phase: this.phase,
      seconds: Math.max(0, this.holdMs - this.faults * penaltySec * 1000) / 1000,
      lostSeconds: this.lostMs / 1000,
      faults: this.faults,
      fault: this.fault,
      lastFault: this.lastFault,
    }
  }

  reset() {
    this.phase = 'waiting'
    this.holdMs = 0
    this.lostMs = 0
    this.faults = 0
    this.fault = null
    this.lastFault = null
    this.lastT = null
    this.misalignedSince = null
  }

  update(s: HoldSample): HoldStatus {
    const { maxSagDeg, maxPikeDeg } = this.rules.body
    const { startDelayMs, graceMs, maxFrameGapMs } = this.rules.timer

    const elapsed = this.lastT === null ? 0 : Math.max(0, s.t - this.lastT)
    const dt = Math.min(elapsed, maxFrameGapMs)
    this.lastT = s.t

    this.fault = !s.inPosition
      ? null
      : s.deviation > maxSagDeg
        ? 'back-arched'
        : -s.deviation > maxPikeDeg
          ? 'hips-high'
          : null
    const aligned = s.inPosition && this.fault === null

    switch (this.phase) {
      case 'waiting':
        if (aligned) {
          this.armedSince = s.t
          this.phase = 'arming'
          this.arming(s.t, startDelayMs)
        }
        break

      case 'arming':
        if (!aligned) this.phase = 'waiting'
        else this.arming(s.t, startDelayMs)
        break

      case 'holding':
        if (!s.inPosition) {
          this.phase = 'waiting'
          this.misalignedSince = null
        } else if (aligned) {
          this.holdMs += dt
          this.misalignedSince = null
        } else {
          this.misalignedSince ??= s.t
          if (s.t - this.misalignedSince < graceMs) {
            this.holdMs += dt // errore ancora entro la tolleranza
          } else {
            this.phase = 'paused'
            this.faults++
            this.lastFault = this.fault
          }
        }
        break

      case 'paused':
        if (!s.inPosition) {
          this.phase = 'waiting'
        } else if (aligned) {
          this.phase = 'holding'
          this.misalignedSince = null
        } else {
          this.lostMs += dt
        }
        break
    }
    return this.status
  }

  /** In linea da abbastanza tempo? Allora parte, accreditando anche l'attesa. */
  private arming(t: number, startDelayMs: number) {
    if (t - this.armedSince >= startDelayMs) {
      this.holdMs += t - this.armedSince
      this.phase = 'holding'
      this.misalignedSince = null
    }
  }
}
