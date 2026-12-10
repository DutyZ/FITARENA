import { describe, expect, it } from 'vitest'
import { CATALOG, exerciseById } from './catalog.ts'
import {
  BLOCK_WEEKS,
  buildWorkoutPlan,
  describeItem,
  MAX_STAGE,
  planPosition,
  sessionForToday,
  SCHEDULE,
  stageFor,
  type PlanInput,
} from './workoutPlan.ts'

const base: PlanInput = { level: 'beginner', workoutDays: 3, exercisesPerSession: 4, weightKg: 90, targetWeightKg: 80, age: 30 }
const ids = (p: PlanInput, block = 0, week = 1, day = 0) => buildWorkoutPlan(p, block, week).days[day].items.map((i) => i.exercise)

describe('catalogo', () => {
  it('ogni id è unico e ogni esercizio ha tutto ciò che serve', () => {
    expect(new Set(CATALOG.map((e) => e.id)).size).toBe(CATALOG.length)
    for (const e of CATALOG) {
      expect(e.howTo.length).toBeGreaterThan(20)
      expect(e.amount.beginner).toBeLessThanOrEqual(e.amount.intermediate)
      expect(e.amount.intermediate).toBeLessThanOrEqual(e.amount.advanced)
    }
  })

  it('ci sono le varianti richieste, contate dalla telecamera come l’esercizio base', () => {
    expect(exerciseById('diamond_pushup')).toMatchObject({ label: 'Piegamenti diamante', trackAs: 'pushup' })
    expect(exerciseById('wide_pushup').trackAs).toBe('pushup')
    expect(exerciseById('sumo_squat').trackAs).toBe('squat')
    expect(exerciseById('pike_pushup').trackAs).toBeUndefined()
  })

  it('ogni gruppo muscolare ha esercizi facili e difficili', () => {
    for (const c of ['push', 'legs', 'core', 'back'] as const) {
      const tiers = CATALOG.filter((e) => e.category === c).map((e) => e.tier)
      expect(Math.min(...tiers)).toBe(1)
      expect(Math.max(...tiers)).toBeGreaterThanOrEqual(4)
    }
  })

  it('id sconosciuto = errore', () => {
    expect(() => exerciseById('boh')).toThrow()
  })
})

describe('scheda di allenamento', () => {
  it('un giorno per ogni allenamento richiesto, senza ripetere lo stesso giorno', () => {
    for (let d = 1; d <= 6; d++) {
      const plan = buildWorkoutPlan({ ...base, workoutDays: d })
      expect(plan.days.map((x) => x.weekday)).toEqual(SCHEDULE[d])
    }
  })

  it('l’utente sceglie quanti esercizi: anche un principiante può farne 6', () => {
    for (const n of [3, 4, 5, 6]) {
      for (const level of ['beginner', 'intermediate', 'advanced'] as const) {
        for (const day of buildWorkoutPlan({ ...base, level, exercisesPerSession: n }).days) expect(day.items).toHaveLength(n)
      }
    }
  })

  it('in una seduta nessun esercizio compare due volte', () => {
    for (let n = 3; n <= 6; n++) {
      for (let days = 1; days <= 6; days++) {
        for (let block = 0; block < 5; block++) {
          for (const d of buildWorkoutPlan({ ...base, workoutDays: days, exercisesPerSession: n }, block).days) {
            const list = d.items.map((i) => i.exercise)
            expect(new Set(list).size).toBe(list.length)
          }
        }
      }
    }
  })

  it('le sedute sono equilibrate: spinta, gambe e addominali non mancano nel "tutto il corpo"', () => {
    const cats = buildWorkoutPlan({ ...base, exercisesPerSession: 4 }).days[0].items.map((i) => i.category)
    expect(cats).toEqual(expect.arrayContaining(['push', 'legs', 'core']))
  })

  it('da 4 giorni: due tipi di seduta che si alternano', () => {
    const plan = buildWorkoutPlan({ ...base, workoutDays: 4 })
    expect(plan.days[0].name).not.toBe(plan.days[1].name)
    expect(plan.days[0].name).toBe(plan.days[2].name)
  })

  it('il livello cambia il carico a parità di esercizio', () => {
    const all = (level: PlanInput['level']) => buildWorkoutPlan({ ...base, level, workoutDays: 6, exercisesPerSession: 6 }).days.flatMap((d) => d.items)
    const beginner = all('beginner')
    const intermediate = all('intermediate')
    const common = beginner.filter((b) => b.reps !== undefined && intermediate.some((i) => i.exercise === b.exercise))
    expect(common.length).toBeGreaterThan(0)
    for (const b of common) expect(intermediate.find((i) => i.exercise === b.exercise)!.reps).toBeGreaterThan(b.reps!)
  })

  it('il plank è a secondi, gli altri a ripetizioni', () => {
    const items = buildWorkoutPlan({ ...base, exercisesPerSession: 6, workoutDays: 3 }).days.flatMap((d) => d.items)
    for (const it of items) expect(it.reps !== undefined).not.toBe(it.seconds !== undefined)
    expect(items.some((i) => i.seconds !== undefined)).toBe(true)
  })

  it('durata sensata e consigli presenti', () => {
    const plan = buildWorkoutPlan({ ...base, exercisesPerSession: 6 })
    for (const d of plan.days) {
      expect(d.minutes).toBeGreaterThanOrEqual(5)
      expect(d.minutes).toBeLessThan(100)
    }
    expect(plan.tips.length).toBeGreaterThan(1)
  })

  it('describeItem', () => {
    const it = buildWorkoutPlan(base).days[0].items[0]
    expect(describeItem({ ...it, sets: 3, reps: 12, seconds: undefined, perSide: false })).toBe('3 × 12')
    expect(describeItem({ ...it, sets: 3, reps: undefined, seconds: 40, perSide: false })).toBe('3 × 40 s')
    expect(describeItem({ ...it, sets: 3, reps: 8, seconds: undefined, perSide: true })).toBe('3 × 8 per lato')
  })
})

describe('la scheda si rinnova ogni 2 settimane', () => {
  it('la fase sale ogni due blocchi, parte dal livello e si ferma al massimo', () => {
    expect(stageFor('beginner', 0)).toBe(0)
    expect(stageFor('beginner', 1)).toBe(1)
    expect(stageFor('beginner', 2)).toBe(1)
    expect(stageFor('beginner', 3)).toBe(2)
    expect(stageFor('intermediate', 0)).toBe(1)
    expect(stageFor('advanced', 0)).toBe(2)
    expect(stageFor('advanced', 50)).toBe(MAX_STAGE)
  })

  it('dopo due settimane compaiono esercizi nuovi e più difficili', () => {
    const tier = (block: number) => Math.max(...buildWorkoutPlan(base, block).days.flatMap((d) => d.items.map((i) => i.tier)))
    expect(tier(1)).toBeGreaterThan(tier(0))
    expect(tier(3)).toBeGreaterThan(tier(1))
    expect(tier(5)).toBeGreaterThan(tier(3))
    // al primo blocco un principiante parte dalle basi
    expect(ids(base, 0)).toEqual(expect.arrayContaining(['squat']))
    expect(ids(base, 0)).not.toContain('diamond_pushup')
  })

  it('con il tempo arrivano le varianti (diamante, bulgaro, ...)', () => {
    const seen = new Set<string>()
    for (let block = 0; block <= 6; block++) {
      for (const d of buildWorkoutPlan({ ...base, workoutDays: 6, exercisesPerSession: 6 }, block).days) d.items.forEach((i) => seen.add(i.exercise))
    }
    expect(seen.has('diamond_pushup')).toBe(true)
    expect(seen.size).toBeGreaterThan(15)
  })

  it('la scheda cambia davvero tra un blocco e l’altro (non solo i numeri)', () => {
    expect(ids(base, 0).join()).not.toBe(ids(base, 1).join())
    expect(ids(base, 1).join()).not.toBe(ids(base, 2).join())
  })

  it('dentro il blocco gli esercizi restano uguali e la seconda settimana ha più ripetizioni', () => {
    const w1 = buildWorkoutPlan({ ...base, level: 'intermediate' }, 0, 1).days[0].items
    const w2 = buildWorkoutPlan({ ...base, level: 'intermediate' }, 0, 2).days[0].items
    expect(w2.map((i) => i.exercise)).toEqual(w1.map((i) => i.exercise))
    const total = (items: typeof w1) => items.reduce((t, i) => t + (i.reps ?? i.seconds ?? 0), 0)
    expect(total(w2)).toBeGreaterThan(total(w1))
  })

  it('con le fasi alte aumentano le serie, mai oltre 5', () => {
    const maxSets = (block: number) => Math.max(...buildWorkoutPlan({ ...base, targetWeightKg: 100 }, block).days.flatMap((d) => d.items.map((i) => i.sets)))
    expect(maxSets(6)).toBeGreaterThan(maxSets(0))
    expect(maxSets(6)).toBeLessThanOrEqual(5)
  })

  it('planPosition: blocchi di 2 settimane, giorni al prossimo rinnovo', () => {
    const start = new Date('2026-01-05T10:00:00Z')
    const at = (days: number) => planPosition(start, new Date(start.getTime() + days * 86_400_000))
    expect(BLOCK_WEEKS).toBe(2)
    expect(at(0)).toMatchObject({ block: 0, weekInBlock: 1, daysToNextBlock: 14 })
    expect(at(7)).toMatchObject({ block: 0, weekInBlock: 2, daysToNextBlock: 7 })
    expect(at(13)).toMatchObject({ block: 0, weekInBlock: 2, daysToNextBlock: 1 })
    expect(at(14)).toMatchObject({ block: 1, weekInBlock: 1, daysToNextBlock: 14 })
    expect(at(30)).toMatchObject({ block: 2, weekInBlock: 1 })
  })

  it('una data di inizio nel futuro vale come primo giorno', () => {
    expect(planPosition(new Date('2027-01-01'), new Date('2026-01-01'))).toMatchObject({ block: 0, weekInBlock: 1 })
  })
})

describe('sessionForToday', () => {
  const plan = buildWorkoutPlan({ ...base, workoutDays: 3 }) // lun, mer, ven

  it('giorno di allenamento: c’è la seduta e la prossima è dopo', () => {
    const r = sessionForToday(plan, 2)
    expect(r.today?.weekday).toBe(2)
    expect(r.next?.weekday).toBe(4)
  })

  it('giorno di riposo: nessuna seduta, la prossima è il primo giorno utile', () => {
    const r = sessionForToday(plan, 1)
    expect(r.today).toBeNull()
    expect(r.next?.weekday).toBe(2)
  })

  it('dopo l’ultima seduta si riparte dalla prima della settimana', () => {
    expect(sessionForToday(plan, 5).next?.weekday).toBe(0)
    expect(sessionForToday(plan, 6).next?.weekday).toBe(0)
    expect(sessionForToday(plan, 4).next?.weekday).toBe(0)
  })

  it('un solo giorno a settimana: nel giorno stesso la prossima è tra sette giorni (lo stesso giorno)', () => {
    const one = buildWorkoutPlan({ ...base, workoutDays: 1 })
    const r = sessionForToday(one, 2)
    expect(r.today?.weekday).toBe(2)
    expect(r.next).toBeNull()
  })
})

describe('obiettivo massa', () => {
  const gain: PlanInput = { ...base, targetWeightKg: 100 }

  it('una serie in più su spinte e gambe, recuperi più lunghi', () => {
    const lose = buildWorkoutPlan(base).days[0].items.find((i) => i.category === 'push')!
    const mass = buildWorkoutPlan(gain).days[0].items.find((i) => i.category === 'push')!
    expect(mass.sets).toBe(lose.sets + 1)
    expect(mass.restSeconds).toBeGreaterThan(lose.restSeconds)
  })

  it('niente esercizi "da fiato" (salti, scalatori)', () => {
    for (let block = 0; block < 6; block++) {
      for (const d of buildWorkoutPlan({ ...gain, workoutDays: 6, exercisesPerSession: 6 }, block).days) {
        for (const i of d.items) expect(['jump_squat', 'mountain_climber']).not.toContain(i.exercise)
      }
    }
  })

  it('chi dimagrisce può invece trovarli', () => {
    const seen = new Set<string>()
    for (let block = 0; block < 6; block++) {
      for (const d of buildWorkoutPlan({ ...base, level: 'advanced', workoutDays: 6, exercisesPerSession: 6 }, block).days) d.items.forEach((i) => seen.add(i.exercise))
    }
    expect([...seen].some((id) => id === 'jump_squat' || id === 'mountain_climber')).toBe(true)
  })
})
