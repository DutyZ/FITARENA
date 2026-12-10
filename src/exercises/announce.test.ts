import { describe, expect, it } from 'vitest'
import { announcement } from './announce.ts'
import type { ExerciseState } from './registry.ts'

const reps = (valid: number, rejected: number, last: null | { valid: boolean; errors: string[] }): ExerciseState =>
  ({ kind: 'reps', phase: 'up', counts: { valid, rejected, total: valid + rejected }, lastRep: last, live: null }) as unknown as ExerciseState

const hold = (seconds: number, faults = 0, lastFault: string | null = null): ExerciseState =>
  ({ kind: 'hold', phase: 'holding', seconds, faults, lastFault, live: null }) as unknown as ExerciseState

describe('cosa dire a voce', () => {
  it('ripetizione valida: dice il numero delle valide', () => {
    const before = reps(4, 1, { valid: true, errors: [] })
    const after = reps(5, 1, { valid: true, errors: [] })
    // l'oggetto lastRep deve essere NUOVO per contare come ripetizione nuova
    expect(announcement(before, after)).toBe('5')
  })

  it('ripetizione scartata: dice il motivo', () => {
    const before = reps(4, 0, { valid: true, errors: [] })
    const after = reps(4, 1, { valid: false, errors: ['not-deep-enough'] })
    expect(announcement(before, after)).toBe('Non sei sceso abbastanza')
  })

  it('nessuna ripetizione nuova = silenzio', () => {
    const rep = { valid: true, errors: [] }
    expect(announcement(reps(3, 0, rep), reps(3, 0, rep))).toBeNull()
    expect(announcement(reps(0, 0, null), reps(0, 0, null))).toBeNull()
  })

  it('plank: ogni 10 secondi dice il tempo, non prima', () => {
    expect(announcement(hold(8.9), hold(9.5))).toBeNull()
    expect(announcement(hold(9.9), hold(10.1))).toBe('10 secondi')
    expect(announcement(hold(10.1), hold(15))).toBeNull()
    expect(announcement(hold(29.9), hold(30.2))).toBe('30 secondi')
  })

  it('plank: un errore nuovo viene detto subito', () => {
    expect(announcement(hold(5, 0), hold(5.1, 1, 'back-arched'))).toBe('Il bacino cala: sollevalo')
    expect(announcement(hold(5, 1, 'back-arched'), hold(5.1, 1, 'back-arched'))).toBeNull()
  })

  it('cambio di tipo di stato (reset) = silenzio', () => {
    expect(announcement(reps(1, 0, null), hold(0))).toBeNull()
  })
})
