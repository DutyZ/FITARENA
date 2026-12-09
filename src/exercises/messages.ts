import type { HoldFault, HoldPhase } from './HoldTimer.ts'
import type { RepError, RepPhase } from './RepCounter.ts'

export const REP_ERROR_MESSAGES: Record<RepError, string> = {
  // piegamenti
  'not-deep-enough': 'Non sei sceso abbastanza',
  'back-arched': 'Schiena troppo inarcata',
  'hips-high': 'Bacino troppo alto',
  'not-extended': 'Non hai esteso le braccia',
  // squat
  'not-deep-squat': 'Non sei sceso abbastanza: scendi di più con il bacino',
  'knees-in': 'Le ginocchia cedono verso l’interno',
  'not-stood-up': 'Non sei tornato in piedi',
  // addominali
  'not-raised': 'Non ti sei sollevato abbastanza',
  'not-lowered': 'Non sei tornato giù',
}

export const PHASE_LABELS: Record<RepPhase, string> = {
  waiting: 'Mettiti in posizione',
  up: 'Su',
  down: 'Giù',
  rising: 'Risalita',
}

export const HOLD_PHASE_LABELS: Record<HoldPhase, string> = {
  waiting: 'Mettiti in posizione',
  arming: 'Resta in linea…',
  holding: 'In corso',
  paused: 'In pausa',
}

export const HOLD_FAULT_MESSAGES: Record<HoldFault, string> = {
  'back-arched': 'Il bacino cala: sollevalo',
  'hips-high': 'Il bacino è troppo alto: abbassalo',
}
