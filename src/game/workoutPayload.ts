import type { ExerciseDefinition, ExerciseState } from '../exercises/index.ts'

export interface WorkoutPayload {
  validReps: number
  rejectedReps: number
  /** Plank: secondi di tenuta validi. Altri esercizi: durata della sessione. */
  seconds: number
}

/** Limite lato server (impostazione max_workout_seconds): oltre, il salvataggio verrebbe rifiutato. */
export const MAX_SESSION_SECONDS = 14400

/**
 * Quello che si invia al database per l'esercizio appena fatto, oppure null se non c'è nulla da salvare.
 * Il punteggio NON è incluso: lo calcola il database.
 */
export function toWorkoutPayload(kind: ExerciseDefinition['kind'], state: ExerciseState | null, sessionSeconds: number): WorkoutPayload | null {
  if (!state) return null
  if (kind === 'hold') {
    if (state.kind !== 'hold') return null
    const seconds = Math.floor(state.seconds)
    return seconds > 0 ? { validReps: 0, rejectedReps: 0, seconds } : null
  }
  if (state.kind !== 'reps' || state.counts.total === 0) return null
  const seconds = Math.min(MAX_SESSION_SECONDS, Math.max(1, Math.round(sessionSeconds)))
  return { validReps: state.counts.valid, rejectedReps: state.counts.rejected, seconds }
}
