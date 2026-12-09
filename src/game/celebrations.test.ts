import { describe, expect, it } from 'vitest'
import { celebrationsFor } from './celebrations.ts'
import type { SubmitResult } from './types.ts'

const base: SubmitResult = {
  workout_id: 'w1',
  points: 10,
  total_points: 60,
  level: { level: 2, name: 'Sprint', min_points: 50, next_level: 3, next_name: 'Atleta', next_min_points: 150 },
  leveled_up: false,
  new_badges: [],
  streak: { current: 1, longest: 1 },
}
const badge = (code: string) => ({ code, name: code, description: 'd', icon: '🎯' })

describe('celebrationsFor', () => {
  it('niente da festeggiare se non cambia nulla', () => {
    expect(celebrationsFor(base)).toEqual([])
  })
  it('un nuovo livello è la prima festa', () => {
    expect(celebrationsFor({ ...base, leveled_up: true })).toEqual([{ kind: 'level', level: 2, name: 'Sprint' }])
  })
  it('ogni badge nuovo ha la sua festa, dopo il livello', () => {
    const r = celebrationsFor({ ...base, leveled_up: true, new_badges: [badge('a'), badge('b')] })
    expect(r.map((c) => c.kind)).toEqual(['level', 'badge', 'badge'])
    expect(r[1]).toMatchObject({ badge: { code: 'a' } })
  })
  it('solo badge, senza livello', () => {
    expect(celebrationsFor({ ...base, new_badges: [badge('x')] }).map((c) => c.kind)).toEqual(['badge'])
  })
  it('livello sconosciuto: nessuna festa di livello', () => {
    const r = celebrationsFor({ ...base, leveled_up: true, level: { ...base.level, level: null, name: null } })
    expect(r).toEqual([])
  })
})
