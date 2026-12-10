import { describe, expect, it } from 'vitest'
import { leaders, remainingText, scoreText, standing } from './challenges.ts'
import type { Challenge } from './types.ts'

const NOW = new Date('2026-12-10T12:00:00Z')
const inHours = (h: number) => new Date(NOW.getTime() + h * 3_600_000).toISOString()

const challenge = (scores: [string, number, 'accepted' | 'invited'][]): Challenge => ({
  id: 'c1',
  exercise: 'pushup',
  label: 'Piegamenti',
  metric: 'valid_reps',
  starts_at: inHours(-24),
  ends_at: inHours(24),
  finished: false,
  creator: 'a',
  is_creator: true,
  my_status: 'accepted',
  members: scores.map(([name, score, status]) => ({ user_id: name, username: name, display_name: name.toUpperCase(), status, score })),
})

describe('remainingText', () => {
  it('ore, giorni, finita', () => {
    expect(remainingText(inHours(-1), NOW)).toBe('finita')
    expect(remainingText(inHours(0.2), NOW)).toBe('finisce tra 1 ora')
    expect(remainingText(inHours(5), NOW)).toBe('finisce tra 5 ore')
    expect(remainingText(inHours(24), NOW)).toBe('finisce tra 1 giorno')
    expect(remainingText(inHours(49), NOW)).toBe('finisce tra 3 giorni')
  })
})

describe('scoreText', () => {
  it('ripetizioni, punti, secondi', () => {
    expect(scoreText('valid_reps', 1)).toBe('1 ripetizione')
    expect(scoreText('valid_reps', 12)).toBe('12 ripetizioni')
    expect(scoreText('points', 1)).toBe('1 punto')
    expect(scoreText('points', 35)).toBe('35 punti')
    expect(scoreText('seconds', 45)).toBe('45 s')
    expect(scoreText('seconds', 125)).toBe('2 min 5 s')
  })
})

describe('standing e leaders', () => {
  const c = challenge([
    ['bob', 30, 'accepted'],
    ['ann', 20, 'accepted'],
    ['cat', 20, 'accepted'],
    ['dan', 0, 'invited'],
  ])

  it('posizione e distacco; a pari merito stessa posizione; gli invitati non contano', () => {
    expect(standing(c, 'bob')).toEqual({ rank: 1, total: 3, behind: 0 })
    expect(standing(c, 'ann')).toEqual({ rank: 2, total: 3, behind: 10 })
    expect(standing(c, 'cat')).toEqual({ rank: 2, total: 3, behind: 10 })
    expect(standing(c, 'dan')).toBeNull()
    expect(standing(c, 'zed')).toBeNull()
  })

  it('chi è in testa (nessuno se tutti a zero)', () => {
    expect(leaders(c)).toEqual(['BOB'])
    expect(leaders(challenge([['a', 5, 'accepted'], ['b', 5, 'accepted']]))).toEqual(['A', 'B'])
    expect(leaders(challenge([['a', 0, 'accepted'], ['b', 0, 'accepted']]))).toEqual([])
  })
})
