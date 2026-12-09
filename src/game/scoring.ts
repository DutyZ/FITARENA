import type { ExerciseRule, LevelInfo } from './types.ts'

/**
 * Anteprima dei punti mostrata PRIMA di salvare. È solo informativa: i punti veri li calcola
 * il database (funzione submit_workout) con le stesse regole, e l'app mostra quelli.
 */
export function computePoints(rule: ExerciseRule, validReps: number, seconds: number): number {
  if (rule.kind === 'reps') return Math.max(0, validReps) * rule.points_per_valid_rep
  if (!rule.seconds_per_point) return 0
  return Math.floor(Math.max(0, seconds) / rule.seconds_per_point)
}

/** "1 punto per ripetizione valida" / "1 punto ogni 5 secondi" */
export function describeRule(rule: ExerciseRule): string {
  if (rule.kind === 'reps') {
    const p = rule.points_per_valid_rep
    return `${p} ${p === 1 ? 'punto' : 'punti'} per ripetizione valida`
  }
  return `1 punto ogni ${rule.seconds_per_point ?? '?'} secondi`
}

export interface LevelProgress {
  /** 0..1: quanto manca al livello successivo (1 se è già il massimo). */
  ratio: number
  /** Punti che mancano al prossimo livello, null se è il massimo. */
  remaining: number | null
}

export function levelProgress(level: LevelInfo, totalPoints: number): LevelProgress {
  if (level.next_min_points === null || level.min_points === null) return { ratio: 1, remaining: null }
  const span = level.next_min_points - level.min_points
  const done = totalPoints - level.min_points
  return {
    ratio: span > 0 ? Math.min(1, Math.max(0, done / span)) : 1,
    remaining: Math.max(0, level.next_min_points - totalPoints),
  }
}

/** 75 → "1:15", 3725 → "1:02:05" */
export function formatDuration(totalSeconds: number): string {
  const s = Math.max(0, Math.round(totalSeconds))
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const sec = s % 60
  const pad = (n: number) => String(n).padStart(2, '0')
  return h > 0 ? `${h}:${pad(m)}:${pad(sec)}` : `${m}:${pad(sec)}`
}

/** plural(1, 'allenamento', 'allenamenti') → "1 allenamento"; plural(3, ...) → "3 allenamenti" */
export function plural(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`
}

/** Medaglie del podio. */
export function medal(rank: number): string {
  return rank === 1 ? '🥇' : rank === 2 ? '🥈' : rank === 3 ? '🥉' : ''
}

/** Il giorno cambia alle 00:00 di questo fuso (deve coincidere con `app_timezone` in GAME.md). */
export const APP_TIMEZONE = 'Europe/Rome'

/** "7 – 13 dic" oppure "1 – 31 dic"; `end` è l'istante dopo la fine del periodo (escluso). */
export function formatPeriodRange(startIso: string, endIso: string): string {
  const fmt = new Intl.DateTimeFormat('it-IT', { day: 'numeric', month: 'short', timeZone: APP_TIMEZONE })
  const start = new Date(startIso)
  const lastDay = new Date(new Date(endIso).getTime() - 60_000) // un minuto prima della fine
  return `${fmt.format(start)} – ${fmt.format(lastDay)}`
}

/** "dicembre 2026" */
export function formatMonth(startIso: string): string {
  return new Intl.DateTimeFormat('it-IT', { month: 'long', year: 'numeric', timeZone: APP_TIMEZONE }).format(new Date(startIso))
}
