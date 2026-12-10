import { describe, expect, it } from 'vitest'
import { awardsText, rivalry, rivalryText } from './wellness.ts'
import type { WellnessRow } from './types.ts'

const row = (name: string, points: number, rank = 0): WellnessRow => ({ rank, user_id: name, username: name, display_name: name.toUpperCase(), points, weighins: 0, diet_days: 0, streak: 0, is_me: false })

describe('rivalry', () => {
  const rows = [row('ann', 30, 1), row('bob', 20, 2), row('me', 15, 3), row('dan', 5, 4)]

  it('chi ti precede, chi ti segue e i distacchi', () => {
    const r = rivalry(rows, 'me')!
    expect(r.rank).toBe(3)
    expect(r.ahead?.username).toBe('bob')
    expect(r.gapToAhead).toBe(5)
    expect(r.behind?.username).toBe('dan')
    expect(r.gapToBehind).toBe(10)
    expect(rivalryText(r)).toBe('3º posto: ti mancano 5 punti per superare BOB.')
  })

  it('in testa: il rivale è chi ti insegue', () => {
    const r = rivalry(rows, 'ann')!
    expect(r.ahead).toBeNull()
    expect(rivalryText(r)).toBe('Sei in testa! BOB è a soli 10 punti: non mollare.')
  })

  it('a pari punti si ha la stessa posizione e nessuno da superare', () => {
    const r = rivalry([row('a', 10, 1), row('me', 10, 1)], 'me')!
    expect(r.rank).toBe(1)
    expect(r.ahead).toBeNull()
    expect(r.behind).toBeNull()
    expect(rivalryText(r)).toMatch(/pari/)
  })

  it('da solo, o non in classifica', () => {
    expect(rivalryText(rivalry([row('me', 3, 1)], 'me')!)).toMatch(/solo/)
    expect(rivalry(rows, 'zed')).toBeNull()
  })
})

describe('awardsText', () => {
  it('somma i punti e dice perché', () => {
    expect(awardsText([])).toBe('')
    expect(awardsText([{ kind: 'diet', day: '2026-12-09', points: 6 }])).toBe('+6 punti costanza: calorie giuste!')
    expect(awardsText([{ kind: 'diet', day: 'a', points: 6 }, { kind: 'diet', day: 'b', points: 3 }])).toBe('+9 punti costanza: 2 giorni con le calorie giuste!')
    expect(awardsText([{ kind: 'progress', day: 'a', points: 10 }, { kind: 'diet', day: 'b', points: 3 }])).toBe('+13 punti costanza: calorie giuste e settimana nella direzione giusta!')
  })
})
