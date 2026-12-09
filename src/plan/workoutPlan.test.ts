import { describe, expect, it } from 'vitest'
import { buildWorkoutPlan, describeItem, planWeek, SCHEDULE } from './workoutPlan.ts'

const base = { level: 'beginner' as const, workoutDays: 3, weightKg: 90, targetWeightKg: 80, age: 30 }

describe('scheda di allenamento', () => {
  it('un giorno per ogni allenamento richiesto, senza ripetere lo stesso giorno', () => {
    for (let d = 1; d <= 6; d++) {
      const plan = buildWorkoutPlan({ ...base, workoutDays: d })
      expect(plan.days).toHaveLength(d)
      expect(new Set(plan.days.map((x) => x.weekday)).size).toBe(d)
      expect(plan.days.map((x) => x.weekday)).toEqual(SCHEDULE[d])
    }
  })

  it('fino a 3 giorni: tutto il corpo ogni volta (4 esercizi)', () => {
    const plan = buildWorkoutPlan(base)
    for (const day of plan.days) expect(day.items.map((i) => i.exercise).sort()).toEqual(['plank', 'pushup', 'situp', 'squat'])
  })

  it('da 4 giorni: due sedute che si alternano', () => {
    const plan = buildWorkoutPlan({ ...base, workoutDays: 4 })
    expect(plan.days[0].items.map((i) => i.exercise)).not.toEqual(plan.days[1].items.map((i) => i.exercise))
    expect(plan.days[0].items.map((i) => i.exercise)).toEqual(plan.days[2].items.map((i) => i.exercise))
  })

  it('il livello cambia il carico', () => {
    const reps = (level: 'beginner' | 'intermediate' | 'advanced') => buildWorkoutPlan({ ...base, level }).days[0].items.find((i) => i.exercise === 'pushup')!.reps!
    expect(reps('beginner')).toBeLessThan(reps('intermediate'))
    expect(reps('intermediate')).toBeLessThan(reps('advanced'))
  })

  it('il plank è a secondi, gli altri a ripetizioni', () => {
    const items = buildWorkoutPlan(base).days[0].items
    expect(items.find((i) => i.exercise === 'plank')).toMatchObject({ seconds: 20 })
    expect(items.find((i) => i.exercise === 'plank')!.reps).toBeUndefined()
    expect(items.find((i) => i.exercise === 'squat')!.seconds).toBeUndefined()
  })

  it('il carico cresce di settimana in settimana', () => {
    const reps = (w: number) => buildWorkoutPlan({ ...base, level: 'intermediate' }, w).days[0].items.find((i) => i.exercise === 'pushup')!.reps!
    expect(reps(2)).toBeGreaterThan(reps(1))
    expect(reps(4)).toBeGreaterThan(reps(3))
  })

  it('obiettivo massa: una serie in più su piegamenti e squat, recuperi più lunghi', () => {
    const lose = buildWorkoutPlan(base).days[0].items
    const gain = buildWorkoutPlan({ ...base, targetWeightKg: 100 }).days[0].items
    expect(gain.find((i) => i.exercise === 'pushup')!.sets).toBe(lose.find((i) => i.exercise === 'pushup')!.sets + 1)
    expect(gain.find((i) => i.exercise === 'situp')!.sets).toBe(lose.find((i) => i.exercise === 'situp')!.sets)
    expect(gain[0].restSeconds).toBeGreaterThan(lose[0].restSeconds)
  })

  it('durata sensata e consigli presenti', () => {
    const plan = buildWorkoutPlan(base)
    for (const d of plan.days) {
      expect(d.minutes).toBeGreaterThanOrEqual(5)
      expect(d.minutes).toBeLessThan(90)
    }
    expect(plan.tips.length).toBeGreaterThan(1)
  })

  it('describeItem', () => {
    expect(describeItem({ exercise: 'pushup', sets: 3, reps: 12, restSeconds: 30 })).toBe('3 × 12')
    expect(describeItem({ exercise: 'plank', sets: 3, seconds: 40, restSeconds: 30 })).toBe('3 × 40 s')
  })
})

describe('planWeek', () => {
  it('conta le settimane dall’inizio e riparte dopo la quarta', () => {
    const start = new Date('2026-01-05T10:00:00Z')
    const at = (days: number) => new Date(start.getTime() + days * 86_400_000)
    expect(planWeek(start, at(0))).toBe(1)
    expect(planWeek(start, at(6))).toBe(1)
    expect(planWeek(start, at(7))).toBe(2)
    expect(planWeek(start, at(27))).toBe(4)
    expect(planWeek(start, at(28))).toBe(1)
  })

  it('una data di inizio nel futuro vale come settimana 1', () => {
    expect(planWeek(new Date('2027-01-01'), new Date('2026-01-01'))).toBe(1)
  })
})
