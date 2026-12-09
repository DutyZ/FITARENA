/**
 * Filtro esponenziale che dipende dal tempo (non dal numero di frame): lo stesso
 * livello di morbidezza a 15 o a 60 FPS. `tauMs` = quanto "ricorda" il passato.
 */
export class TimeSmoother {
  private readonly tauMs: number
  private value: number | null = null
  private lastT = 0

  constructor(tauMs: number) {
    this.tauMs = tauMs
  }

  /** Aggiunge una misura all'istante `t` (ms) e restituisce il valore filtrato. */
  push(x: number, t: number): number {
    if (this.value === null || this.tauMs <= 0) {
      this.value = x
    } else {
      const dt = Math.max(0, t - this.lastT)
      const alpha = 1 - Math.exp(-dt / this.tauMs)
      this.value += alpha * (x - this.value)
    }
    this.lastT = t
    return this.value
  }

  reset() {
    this.value = null
  }
}
