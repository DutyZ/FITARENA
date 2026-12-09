import { describe, expect, it } from 'vitest'
import type { HoldState, RepState } from '../exercises/index.ts'
import { MAX_SESSION_SECONDS, toWorkoutPayload } from './workoutPayload.ts'

const reps = (valid: number, rejected: number): RepState => ({
  kind: 'reps',
  phase: 'up',
  counts: { valid, rejected, total: valid + rejected },
  lastRep: null,
  live: null,
})
const hold = (seconds: number): HoldState => ({ kind: 'hold', phase: 'holding', seconds, lostSeconds: 0, faults: 0, fault: null, lastFault: null, live: null })

describe('toWorkoutPayload', () => {
  it('ripetizioni: valide, scartate e durata della sessione ("12 fatti, 10 validi")', () => {
    expect(toWorkoutPayload('reps', reps(10, 2), 95.4)).toEqual({ validReps: 10, rejectedReps: 2, seconds: 95 })
  })
  it('anche solo scartate si salvano (0 punti, ma restano registrate)', () => {
    expect(toWorkoutPayload('reps', reps(0, 4), 30)).toEqual({ validReps: 0, rejectedReps: 4, seconds: 30 })
  })
  it('niente da salvare se non è stata fatta nessuna ripetizione', () => {
    expect(toWorkoutPayload('reps', reps(0, 0), 60)).toBeNull()
    expect(toWorkoutPayload('reps', null, 60)).toBeNull()
  })
  it('la durata è almeno 1 s e al massimo il limite del server', () => {
    expect(toWorkoutPayload('reps', reps(3, 0), 0)?.seconds).toBe(1)
    expect(toWorkoutPayload('reps', reps(3, 0), 99999)?.seconds).toBe(MAX_SESSION_SECONDS)
  })
  it('plank: solo i secondi validi, arrotondati per difetto, senza ripetizioni', () => {
    expect(toWorkoutPayload('hold', hold(62.9), 500)).toEqual({ validReps: 0, rejectedReps: 0, seconds: 62 })
  })
  it('plank senza secondi: niente da salvare', () => {
    expect(toWorkoutPayload('hold', hold(0.4), 10)).toBeNull()
  })
  it('stato di un altro tipo di esercizio: ignorato', () => {
    expect(toWorkoutPayload('hold', reps(5, 0), 10)).toBeNull()
    expect(toWorkoutPayload('reps', hold(30), 10)).toBeNull()
  })
})
