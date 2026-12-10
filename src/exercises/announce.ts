// Cosa dire a voce durante l'allenamento. Funzione pura (si prova senza telefono né audio).
import type { ExerciseState } from './registry.ts'
import { HOLD_FAULT_MESSAGES, REP_ERROR_MESSAGES } from './messages.ts'

/** Ogni quanti secondi di plank dire il tempo. */
export const HOLD_ANNOUNCE_EVERY_SEC = 10

/**
 * La frase da dire passando da uno stato all'altro, oppure null se non c'è nulla da dire.
 * Ripetizione valida → il numero ("12"); scartata → il motivo; plank → i secondi ogni 10 e gli errori.
 */
export function announcement(before: ExerciseState, after: ExerciseState): string | null {
  if (before.kind === 'reps' && after.kind === 'reps') {
    const rep = after.lastRep
    if (!rep || rep === before.lastRep) return null
    return rep.valid ? String(after.counts.valid) : REP_ERROR_MESSAGES[rep.errors[0]]
  }
  if (before.kind === 'hold' && after.kind === 'hold') {
    if (after.faults > before.faults && after.lastFault) return HOLD_FAULT_MESSAGES[after.lastFault]
    const was = Math.floor(before.seconds / HOLD_ANNOUNCE_EVERY_SEC)
    const now = Math.floor(after.seconds / HOLD_ANNOUNCE_EVERY_SEC)
    if (now > was && now > 0) return `${now * HOLD_ANNOUNCE_EVERY_SEC} secondi`
  }
  return null
}
