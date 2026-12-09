import { describe, expect, it } from 'vitest'
import { computePoints, describeRule, formatDuration, formatMonth, formatPeriodRange, levelProgress, medal } from './scoring.ts'
import type { ExerciseRule, LevelInfo } from './types.ts'

const reps: ExerciseRule = { exercise: 'pushup', label: 'Piegamenti', kind: 'reps', points_per_valid_rep: 1, seconds_per_point: null }
const plank: ExerciseRule = { exercise: 'plank', label: 'Plank', kind: 'hold', points_per_valid_rep: 0, seconds_per_point: 5 }

describe('computePoints (anteprima, uguale al calcolo del database)', () => {
  it('1 punto per ripetizione valida: 12 fatti, 10 validi = 10', () => {
    expect(computePoints(reps, 10, 90)).toBe(10)
    expect(computePoints({ ...reps, points_per_valid_rep: 3 }, 4, 0)).toBe(12)
  })
  it('plank: 1 punto ogni 5 secondi interi', () => {
    expect([0, 4, 5, 12, 59, 60].map((s) => computePoints(plank, 0, s))).toEqual([0, 0, 1, 2, 11, 12])
  })
  it('valori negativi non danno punti negativi', () => {
    expect(computePoints(reps, -3, 0)).toBe(0)
    expect(computePoints(plank, 0, -10)).toBe(0)
  })
  it('plank senza regola dei secondi: 0', () => {
    expect(computePoints({ ...plank, seconds_per_point: null }, 0, 100)).toBe(0)
  })
})

describe('describeRule', () => {
  it('testi leggibili', () => {
    expect(describeRule(reps)).toBe('1 punto per ripetizione valida')
    expect(describeRule({ ...reps, points_per_valid_rep: 2 })).toBe('2 punti per ripetizione valida')
    expect(describeRule(plank)).toBe('1 punto ogni 5 secondi')
  })
})

describe('levelProgress', () => {
  const lvl: LevelInfo = { level: 2, name: 'Sprint', min_points: 50, next_level: 3, next_name: 'Atleta', next_min_points: 150 }
  it('percentuale verso il livello successivo', () => {
    expect(levelProgress(lvl, 50)).toEqual({ ratio: 0, remaining: 100 })
    expect(levelProgress(lvl, 100)).toEqual({ ratio: 0.5, remaining: 50 })
    expect(levelProgress(lvl, 149).remaining).toBe(1)
  })
  it('al livello massimo la barra è piena', () => {
    expect(levelProgress({ ...lvl, next_level: null, next_name: null, next_min_points: null }, 9000)).toEqual({ ratio: 1, remaining: null })
  })
  it('non esce mai da 0..1', () => {
    expect(levelProgress(lvl, 0).ratio).toBe(0)
    expect(levelProgress(lvl, 500).ratio).toBe(1)
  })
})

describe('formattazione', () => {
  it('durate', () => {
    expect(formatDuration(0)).toBe('0:00')
    expect(formatDuration(75)).toBe('1:15')
    expect(formatDuration(3725)).toBe('1:02:05')
  })
  it('medaglie', () => {
    expect([1, 2, 3, 4].map(medal)).toEqual(['🥇', '🥈', '🥉', ''])
  })
  it('intervallo di una settimana: la fine è esclusa (lunedì 00:00 successivo)', () => {
    // settimana Lun 7 – Dom 13 dicembre 2026, fuso Europe/Rome (UTC+1 d'inverno)
    expect(formatPeriodRange('2026-12-06T23:00:00Z', '2026-12-13T23:00:00Z')).toBe('7 dic – 13 dic')
  })
  it('nome del mese', () => {
    expect(formatMonth('2026-11-30T23:00:00Z')).toBe('dicembre 2026')
  })
})

describe('plural', () => {
  it('singolare solo per 1', async () => {
    const { plural } = await import('./scoring.ts')
    expect(plural(1, 'allenamento', 'allenamenti')).toBe('1 allenamento')
    expect(plural(0, 'allenamento', 'allenamenti')).toBe('0 allenamenti')
    expect(plural(3, 'allenamento', 'allenamenti')).toBe('3 allenamenti')
  })
})
