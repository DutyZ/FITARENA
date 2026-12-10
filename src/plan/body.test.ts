import { describe, expect, it } from 'vitest'
import {
  bmr,
  computeNutrition,
  directionOf,
  formatWeeks,
  LIMITS,
  MIN_KCAL,
  minHealthyWeightKg,
  validateBodyProfile,
  weeksToGoal,
  type BodyProfile,
} from './body.ts'

const base: BodyProfile = {
  sex: 'male',
  age: 30,
  heightCm: 180,
  weightKg: 90,
  targetWeightKg: 80,
  activity: 'light',
  level: 'beginner',
  workoutDays: 3,
  exercisesPerSession: 4,
  pace: 'normal',
  cheatMealsPerWeek: 0,
  cheatExtraKcal: 600,
}
const p = (over: Partial<BodyProfile> = {}): BodyProfile => ({ ...base, ...over })

describe('metabolismo e fabbisogno', () => {
  it('Mifflin-St Jeor: uomo 30 anni, 180 cm, 90 kg = 900 + 1125 − 150 + 5 = 1880 kcal a riposo', () => {
    expect(Math.round(bmr(base))).toBe(1880)
  })

  it('donna: 161 kcal in meno di un uomo identico, meno la differenza di +5', () => {
    expect(bmr(base) - bmr(p({ sex: 'female' }))).toBe(166)
  })

  it('il fabbisogno cresce con lo stile di vita', () => {
    const k = (a: BodyProfile['activity']) => computeNutrition(p({ activity: a, targetWeightKg: 90 })).maintenance
    expect(k('sedentary')).toBeLessThan(k('light'))
    expect(k('light')).toBeLessThan(k('moderate'))
    expect(k('moderate')).toBeLessThan(k('active'))
  })
})

describe('direzione dell’obiettivo', () => {
  it('perdere / prendere / mantenere', () => {
    expect(directionOf(p())).toBe('lose')
    expect(directionOf(p({ targetWeightKg: 95 }))).toBe('gain')
    expect(directionOf(p({ targetWeightKg: 90.3 }))).toBe('maintain')
  })

  it('sotto i 18 anni solo mantenimento, con avviso', () => {
    const plan = computeNutrition(p({ age: 16 }))
    expect(plan.direction).toBe('maintain')
    expect(plan.dailyKcal).toBe(plan.maintenance)
    expect(plan.warnings.join(' ')).toMatch(/18 anni/)
  })
})

describe('calorie giornaliere', () => {
  it('dimagrire: meno del mantenimento, ritmo normale ≈ 550 kcal di deficit', () => {
    const n = computeNutrition(p())
    expect(n.direction).toBe('lose')
    expect(n.dailyKcal).toBeLessThan(n.maintenance)
    expect(n.dailyDelta).toBe(-550)
    expect(n.kgPerWeek).toBeCloseTo(0.5, 1)
  })

  it('il deficit non supera il 25% del fabbisogno', () => {
    const n = computeNutrition(p({ pace: 'fast', weightKg: 60, targetWeightKg: 50, heightCm: 175, activity: 'sedentary' }))
    expect(-n.dailyDelta).toBeLessThanOrEqual(n.maintenance * 0.25 + 1)
  })

  it('non scende mai sotto il minimo di sicurezza', () => {
    const n = computeNutrition(p({ sex: 'female', age: 60, heightCm: 155, weightKg: 52, targetWeightKg: 48, activity: 'sedentary', pace: 'fast' }))
    expect(n.dailyKcal).toBeGreaterThanOrEqual(MIN_KCAL.female)
  })

  it('massa: sopra il mantenimento, al massimo +500 kcal', () => {
    const n = computeNutrition(p({ targetWeightKg: 98, pace: 'fast' }))
    expect(n.direction).toBe('gain')
    expect(n.dailyDelta).toBeGreaterThan(0)
    expect(n.dailyDelta).toBeLessThanOrEqual(500)
  })

  it('il budget settimanale è 7 giorni di calorie giornaliere', () => {
    const n = computeNutrition(p())
    expect(n.weeklyKcal).toBe(n.dailyKcal * 7)
  })
})

describe('tempo per arrivare all’obiettivo', () => {
  it('10 kg al ritmo di mezzo chilo = circa 20 settimane (un po’ di più, il fabbisogno cala col peso)', () => {
    const eta = computeNutrition(p()).etaNoCheats!
    expect(eta.weeks).toBeGreaterThan(19)
    expect(eta.weeks).toBeLessThan(26)
  })

  it('gli sgarri allungano i tempi, uno alla volta', () => {
    const w = (m: number) => computeNutrition(p({ cheatMealsPerWeek: m })).eta!.weeks
    expect(w(1)).toBeGreaterThan(w(0))
    expect(w(2)).toBeGreaterThan(w(1))
  })

  it('con troppi sgarri non ci si arriva', () => {
    const n = computeNutrition(p({ cheatMealsPerWeek: 7, cheatExtraKcal: 2000 }))
    expect(n.eta).toBeNull()
    expect(n.warnings.join(' ')).toMatch(/sgarri/)
  })

  it('negli scenari 0..4 sgarri i tempi non diminuiscono mai per chi dimagrisce', () => {
    const { scenarios } = computeNutrition(p())
    expect(scenarios.map((s) => s.meals)).toEqual([0, 1, 2, 3, 4])
    const weeks = scenarios.map((s) => s.eta?.weeks ?? Infinity)
    for (let i = 1; i < weeks.length; i++) expect(weeks[i]).toBeGreaterThanOrEqual(weeks[i - 1])
  })

  it('chi vuole prendere massa: gli sgarri NON accorciano i tempi (sono calorie grasse)', () => {
    const w = (m: number) => computeNutrition(p({ targetWeightKg: 98, cheatMealsPerWeek: m })).eta!.weeks
    expect(w(2)).toBe(w(0))
    expect(w(4)).toBe(w(0))
  })

  it('compensazione: ripartisce le calorie degli sgarri sugli altri giorni', () => {
    const n = computeNutrition(p({ cheatMealsPerWeek: 2, cheatExtraKcal: 700 }))
    expect(n.compensatedKcal).toBe(Math.round(n.dailyKcal - (2 * 700) / 7))
    expect(n.compensationPossible).toBe(true)
  })

  it('compensazione non possibile se porta sotto il minimo', () => {
    const n = computeNutrition(p({ sex: 'female', age: 40, heightCm: 160, weightKg: 62, targetWeightKg: 55, activity: 'sedentary', cheatMealsPerWeek: 6, cheatExtraKcal: 1500 }))
    expect(n.compensationPossible).toBe(false)
    expect(n.compensatedKcal).toBeGreaterThanOrEqual(MIN_KCAL.female)
  })

  it('weeksToGoal: nessuna attesa se si è già all’obiettivo', () => {
    expect(weeksToGoal(p({ targetWeightKg: 90 }), 2500, 0)?.weeks).toBe(0)
  })
})

describe('sgarri per chi mette massa', () => {
  const gain = (over: Partial<BodyProfile> = {}) => computeNutrition(p({ targetWeightKg: 98, pace: 'normal', ...over }))

  it('gli sgarri rientrano nel budget settimanale: i giorni normali scendono', () => {
    const n = gain({ cheatMealsPerWeek: 2, cheatExtraKcal: 600 })
    expect(n.cheatsMode).toBe('budgeted')
    expect(n.compensatedKcal).toBe(Math.round(n.dailyKcal - (2 * 600) / 7))
    expect(n.compensatedKcal).toBeLessThan(n.dailyKcal)
  })

  it('con pochi sgarri si resta in surplus e il tempo non cambia', () => {
    const n = gain({ cheatMealsPerWeek: 1, cheatExtraKcal: 500 })
    expect(n.compensationPossible).toBe(true)
    expect(n.eta!.weeks).toBe(n.etaNoCheats!.weeks)
    expect(n.compensatedKcal).toBeGreaterThanOrEqual(n.maintenance)
  })

  it('con troppi sgarri i giorni normali andrebbero sotto il mantenimento: segnalato', () => {
    const n = gain({ cheatMealsPerWeek: 7, cheatExtraKcal: 2000 })
    expect(n.compensationPossible).toBe(false)
    expect(n.warnings.join(' ')).toMatch(/mantenimento/)
  })

  it('mangiati in più, gli sgarri superano il limite utile per i muscoli', () => {
    const few = gain({ cheatMealsPerWeek: 0 })
    expect(few.cheatsOverLeanCap).toBe(false)
    expect(few.leanSurplusCapWeek).toBe(Math.round(0.35 * 7700))
    const many = gain({ cheatMealsPerWeek: 4, cheatExtraKcal: 800 })
    expect(many.cheatsOverLeanCap).toBe(true)
    expect(many.warnings.join(' ')).toMatch(/grasso/)
  })

  it('gli scenari 0-4 dicono surplus settimanale e calorie dei giorni normali', () => {
    const { scenarios, dailyKcal } = gain({ cheatExtraKcal: 700 })
    expect(scenarios[0].normalDayKcal).toBe(dailyKcal)
    for (let i = 1; i < scenarios.length; i++) {
      expect(scenarios[i].normalDayKcal).toBeLessThan(scenarios[i - 1].normalDayKcal)
      expect(scenarios[i].weeklyBalanceIfExtra).toBeGreaterThan(scenarios[i - 1].weeklyBalanceIfExtra)
    }
  })

  it('il surplus giornaliero per la massa è prudente (max +400 kcal)', () => {
    expect(gain({ pace: 'fast' }).dailyDelta).toBeLessThanOrEqual(400)
    expect(gain({ pace: 'fast' }).kgPerWeek).toBeLessThanOrEqual(0.36)
  })

  it('chi dimagrisce continua ad avere gli sgarri come calorie in più', () => {
    const n = computeNutrition(p({ cheatMealsPerWeek: 2 }))
    expect(n.cheatsMode).toBe('extra')
    expect(n.leanSurplusCapWeek).toBeNull()
    expect(n.eta!.weeks).toBeGreaterThan(n.etaNoCheats!.weeks)
  })
})

describe('validazione', () => {
  it('un profilo corretto non ha errori', () => {
    expect(validateBodyProfile(base)).toEqual({})
  })

  it('segnala età, altezza e pesi fuori scala', () => {
    const e = validateBodyProfile(p({ age: 9, heightCm: 20, weightKg: 5, targetWeightKg: 1000 }))
    expect(Object.keys(e).sort()).toEqual(['age', 'heightCm', 'targetWeightKg', 'weightKg'])
  })

  it('rifiuta un obiettivo sotto il peso sano per l’altezza', () => {
    const e = validateBodyProfile(p({ heightCm: 180, weightKg: 70, targetWeightKg: 55 }))
    expect(e.targetWeightKg).toMatch(/minimo sano/)
    expect(minHealthyWeightKg(180)).toBe(60.0)
  })

  it('gli esercizi per allenamento: da 3 a 6', () => {
    expect(validateBodyProfile(p({ exercisesPerSession: 2 })).exercisesPerSession).toBeDefined()
    expect(validateBodyProfile(p({ exercisesPerSession: 7 })).exercisesPerSession).toBeDefined()
    expect(validateBodyProfile(p({ exercisesPerSession: 6 })).exercisesPerSession).toBeUndefined()
  })

  it('gli sgarri hanno un tetto', () => {
    const e = validateBodyProfile(p({ cheatMealsPerWeek: LIMITS.cheatMeals.max + 1, cheatExtraKcal: 5 }))
    expect(e.cheatMealsPerWeek).toBeDefined()
    expect(e.cheatExtraKcal).toBeDefined()
  })

  it('numeri non finiti (NaN) sono errori', () => {
    expect(validateBodyProfile(p({ weightKg: NaN })).weightKg).toBeDefined()
  })
})

describe('formatWeeks', () => {
  it('scrive tempi leggibili', () => {
    expect(formatWeeks(0.4)).toBe('meno di una settimana')
    expect(formatWeeks(1)).toBe('circa 1 settimana')
    expect(formatWeeks(6)).toBe('circa 6 settimane')
    expect(formatWeeks(22)).toBe('circa 5 mesi')
    expect(formatWeeks(48)).toBe('circa 11 mesi')
    expect(formatWeeks(52)).toBe('circa 1 anno')
    expect(formatWeeks(70)).toBe('circa 1 anno e 4 mesi')
  })
})
