// Allenamenti "a mano" (telecamera spenta): l'app non può controllare le ripetizioni, quindi valgono meno punti
// e c'è un tetto giornaliero. I numeri veri li decide il database (impostazioni in GAME.md); qui servono solo
// per mostrare l'anteprima.

export interface ManualRules {
  /** Percentuale dei punti normali. */
  percent: number
  /** Massimo di punti al giorno con gli allenamenti a mano. */
  dailyCap: number
}

export const DEFAULT_MANUAL_RULES: ManualRules = { percent: 50, dailyCap: 60 }

/** Come il database: divisione intera (arrotonda per difetto). */
export function manualPoints(fullPoints: number, percent: number): number {
  return Math.floor((Math.max(0, fullPoints) * Math.max(0, percent)) / 100)
}

/** Legge le regole dalle righe di game_settings; valori mancanti o strani = quelli di partenza. */
export function parseManualRules(rows: readonly { key: string; value: string }[]): ManualRules {
  const num = (key: string, fallback: number) => {
    const row = rows.find((r) => r.key === key)
    const n = row ? Number(row.value) : NaN
    return Number.isFinite(n) && n >= 0 ? Math.floor(n) : fallback
  }
  return { percent: num('manual_points_percent', DEFAULT_MANUAL_RULES.percent), dailyCap: num('manual_daily_points_cap', DEFAULT_MANUAL_RULES.dailyCap) }
}

/** Punti che vedrai: quelli ridotti, ma mai oltre quello che resta del tetto di oggi. */
export function previewManualPoints(fullPoints: number, rules: ManualRules, alreadyToday = 0): { points: number; capped: boolean } {
  const reduced = manualPoints(fullPoints, rules.percent)
  const room = Math.max(0, rules.dailyCap - Math.max(0, alreadyToday))
  return { points: Math.min(reduced, room), capped: reduced > room }
}

const KEY = 'fitarena.track-mode'
export type TrackMode = 'camera' | 'manual' | 'guided'

/** Come si allena l'utente (con o senza telecamera): si ricorda per la volta dopo. */
export function loadTrackMode(store: Pick<Storage, 'getItem'> | null = typeof localStorage === 'undefined' ? null : localStorage): TrackMode {
  try {
    const saved = store?.getItem(KEY)
    return saved === 'manual' || saved === 'guided' ? saved : 'camera'
  } catch {
    return 'camera'
  }
}

export function saveTrackMode(mode: TrackMode, store: Pick<Storage, 'setItem'> | null = typeof localStorage === 'undefined' ? null : localStorage) {
  try {
    store?.setItem(KEY, mode)
  } catch {
    // modalità privata: vale finché l'app resta aperta
  }
}
