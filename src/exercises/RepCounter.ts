import type { CycleThresholds } from './config.ts'

/**
 * Fasi di una ripetizione:  su → giù → (risalita) → su
 *  - waiting: non in posizione, oppure non ancora tornato in alto: non si conta niente
 *  - up:      posizione di partenza, pronto a partire
 *  - down:    discesa e punto più basso
 *  - rising:  risalita, in attesa di tornare in alto
 */
export type RepPhase = 'waiting' | 'up' | 'down' | 'rising'

export type RepError =
  // piegamenti
  | 'not-deep-enough' // il gomito non è sceso abbastanza
  | 'not-extended' // in alto le braccia non si sono estese
  | 'back-arched' // bacino che cede verso il pavimento
  | 'hips-high' // bacino troppo alto
  // squat
  | 'not-deep-squat' // anca/ginocchio non scesi abbastanza
  | 'not-stood-up' // non sei tornato in piedi
  | 'knees-in' // ginocchia che collassano verso l'interno
  // addominali
  | 'not-raised' // busto non sollevato abbastanza
  | 'not-lowered' // non sei tornato giù

/** Un controllo di forma: se il valore PEGGIORE di `metric` nella ripetizione supera `limit`, è un errore. */
export interface RepCheck {
  metric: string
  limit: number
  error: RepError
}

export interface RepRules {
  thresholds: CycleThresholds
  /** Errore se in basso l'angolo non scende abbastanza. */
  depthError: RepError
  /** Errore se in alto l'angolo non torna abbastanza. */
  extensionError: RepError
  checks: readonly RepCheck[]
}

/** Una misura (già filtrata) per ogni frame. */
export interface RepSample {
  /** Tempo in ms (qualsiasi origine, purché cresca). */
  t: number
  /** Angolo principale in gradi: grande in alto, piccolo in basso. */
  angle: number
  /** Misure di forma (valori più alti = peggio), una per ogni controllo in `rules.checks`. */
  metrics?: Record<string, number>
  /** La persona è nella posizione giusta per l'esercizio. */
  inPosition: boolean
}

export interface RepResult {
  valid: boolean
  /** Motivi dello scarto, in ordine di importanza (vuoto se valida). */
  errors: RepError[]
  /** Angolo minimo raggiunto in basso. */
  minAngle: number
  /** Angolo massimo raggiunto alla fine, in alto. */
  peakAngle: number
  /** Valore peggiore di ogni misura di forma durante la ripetizione. */
  worst: Record<string, number>
  startedAt: number
  endedAt: number
}

export interface RepCounts {
  valid: number
  rejected: number
  /** Tutte le ripetizioni fatte: valide + scartate. */
  total: number
}

/**
 * Macchina a stati che trasforma una serie di angoli in ripetizioni valide/scartate.
 * Non conosce MediaPipe né React né l'esercizio: riceve solo numeri, quindi si testa con
 * sequenze simulate. Serve a piegamenti, squat e addominali.
 */
export class RepCounter {
  private readonly rules: RepRules

  private _phase: RepPhase = 'waiting'
  private _lastRep: RepResult | null = null
  private valid = 0
  private rejected = 0

  // misure della ripetizione in corso
  private startedAt = 0
  private minAngle = Infinity
  private peakAngle = -Infinity
  private worst: Record<string, number> = {}
  // riferimento per capire se la risalita è ferma
  private progressAngle = -Infinity
  private progressAt = 0

  constructor(rules: RepRules) {
    this.rules = rules
  }

  get phase(): RepPhase {
    return this._phase
  }

  get counts(): RepCounts {
    return { valid: this.valid, rejected: this.rejected, total: this.valid + this.rejected }
  }

  get lastRep(): RepResult | null {
    return this._lastRep
  }

  reset() {
    this._phase = 'waiting'
    this._lastRep = null
    this.valid = 0
    this.rejected = 0
  }

  /** Elabora un campione. Restituisce la ripetizione se questo campione ne chiude una. */
  update(s: RepSample): RepResult | null {
    if (!s.inPosition) {
      // fuori posizione: la ripetizione in corso viene annullata, senza contarla
      this._phase = 'waiting'
      return null
    }

    const { upMin, downStart, turnDelta } = this.rules.thresholds

    switch (this._phase) {
      case 'waiting':
        if (s.angle >= upMin) this._phase = 'up'
        return null

      case 'up':
        if (s.angle < downStart) {
          this.startRep(s)
          this._phase = 'down'
        }
        return null

      case 'down':
        this.track(s)
        if (s.angle >= this.minAngle + turnDelta) {
          // l'angolo ha smesso di scendere: inizia la risalita
          this._phase = 'rising'
          this.progressAngle = s.angle
          this.progressAt = s.t
          return this.rising(s)
        }
        return null

      case 'rising':
        return this.rising(s)
    }
  }

  private startRep(s: RepSample) {
    this.startedAt = s.t
    this.minAngle = s.angle
    this.peakAngle = -Infinity
    this.worst = {}
    this.track(s)
  }

  private track(s: RepSample) {
    this.minAngle = Math.min(this.minAngle, s.angle)
    for (const [metric, value] of Object.entries(s.metrics ?? {})) {
      this.worst[metric] = Math.max(this.worst[metric] ?? -Infinity, value)
    }
  }

  private rising(s: RepSample): RepResult | null {
    const { upMin, turnDelta, stallMs, stallEps } = this.rules.thresholds
    this.track(s)
    this.peakAngle = Math.max(this.peakAngle, s.angle)
    if (s.angle > this.progressAngle + stallEps) {
      this.progressAngle = s.angle
      this.progressAt = s.t
    }

    // Tornato in alto: ripetizione completa, si può ripartire subito
    if (s.angle >= upMin) return this.finish(s.t, 'up')

    // Ha ricominciato a scendere senza tornare in alto: chiudo questa e ne parte un'altra
    if (s.angle <= this.peakAngle - turnDelta) {
      const result = this.finish(s.t, 'down')
      this.startRep(s)
      return result
    }

    // Fermo a metà strada: chiudo e aspetto che torni in alto prima di contare ancora
    if (s.t - this.progressAt >= stallMs) return this.finish(s.t, 'waiting')

    return null
  }

  /** Valuta la ripetizione appena finita e passa alla fase successiva. */
  private finish(t: number, next: RepPhase): RepResult | null {
    this._phase = next
    const { depthMax, attemptBelow, upMin } = this.rules.thresholds

    // Un tremolio che non è nemmeno un tentativo di ripetizione non conta
    if (this.minAngle > attemptBelow) return null

    const errors: RepError[] = []
    if (this.minAngle > depthMax) errors.push(this.rules.depthError)
    for (const check of this.rules.checks) {
      if ((this.worst[check.metric] ?? -Infinity) > check.limit) errors.push(check.error)
    }
    if (this.peakAngle < upMin) errors.push(this.rules.extensionError)

    const result: RepResult = {
      valid: errors.length === 0,
      errors,
      minAngle: this.minAngle,
      peakAngle: this.peakAngle,
      worst: { ...this.worst },
      startedAt: this.startedAt,
      endedAt: t,
    }
    if (result.valid) this.valid++
    else this.rejected++
    this._lastRep = result
    return result
  }
}
