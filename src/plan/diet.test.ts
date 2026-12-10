import { describe, expect, it } from 'vitest'
import { activeSlots, alternativesFor, buildDietDay, buildDietWeek, dishesFor, fitToKcal, itemAt, MAX_SCALE, MIN_SCALE, proteinGoal, slotShare } from './diet.ts'
import { FOODS, isVegetarian, RECIPES, SLOT_SHARE, SLOTS } from './foods.ts'

const TARGETS = [1200, 1500, 1700, 2000, 2500, 3000, 3400]

describe('catalogo ricette', () => {
  it('id unici, ingredienti validi, almeno 9 ricette per pasto', () => {
    expect(new Set(RECIPES.map((r) => r.id)).size).toBe(RECIPES.length)
    for (const r of RECIPES) for (const [food, grams] of r.ingredients) {
      expect(FOODS[food], r.id).toBeDefined()
      expect(grams).toBeGreaterThan(0)
    }
    for (const slot of SLOTS) expect(RECIPES.filter((r) => r.slot === slot).length).toBeGreaterThanOrEqual(9)
  })

  it('le calorie di ogni ricetta sono plausibili per il suo pasto', () => {
    const range = { breakfast: [250, 450], lunch: [400, 700], snack: [100, 220], dinner: [400, 700] } as const
    for (const r of RECIPES) {
      const k = itemAt(r, 1).kcal
      expect(k, `${r.id}: ${k} kcal`).toBeGreaterThanOrEqual(range[r.slot][0])
      expect(k, `${r.id}: ${k} kcal`).toBeLessThanOrEqual(range[r.slot][1])
    }
  })

  it('anche con i vegetariani ci sono scelte per ogni pasto', () => {
    for (const slot of SLOTS) expect(RECIPES.filter((r) => r.slot === slot && isVegetarian(r)).length).toBeGreaterThanOrEqual(5)
    expect(isVegetarian(RECIPES.find((r) => r.id === 'rice_chicken')!)).toBe(false)
    expect(isVegetarian(RECIPES.find((r) => r.id === 'pasta_lentils')!)).toBe(true)
  })
})

describe('porzioni', () => {
  it('le calorie sono la somma degli ingredienti e i grammi sono multipli di 5', () => {
    const item = itemAt(RECIPES[0], 1.3)
    expect(item.kcal).toBeCloseTo(item.ingredients.reduce((t, i) => t + i.kcal, 0), -1)
    for (const i of item.ingredients) expect(i.grams % 5).toBe(0)
  })

  it('fitToKcal si avvicina alle calorie volute, nei limiti di porzione', () => {
    const r = RECIPES.find((x) => x.id === 'pasta_tomato')!
    expect(Math.abs(fitToKcal(r, 600).kcal - 600)).toBeLessThanOrEqual(20)
    expect(fitToKcal(r, 100).scale).toBe(MIN_SCALE)
    expect(fitToKcal(r, 5000).scale).toBe(MAX_SCALE)
  })
})

describe('dieta del giorno', () => {
  it('quattro pasti nell’ordine giusto, e il totale è entro il 5% dell’obiettivo', () => {
    for (const target of TARGETS) {
      const day = buildDietDay(target)
      expect(day.items.map((i) => i.slot)).toEqual(['breakfast', 'lunch', 'snack', 'dinner'])
      expect(Math.abs(day.kcal - target) / target, `${target}: ${day.kcal}`).toBeLessThanOrEqual(0.05)
    }
  })

  it('i pasti seguono le quote del giorno (colazione 25%, pranzo 35%, spuntino 10%, cena 30%)', () => {
    const day = buildDietDay(2000)
    for (const item of day.items) expect(Math.abs(item.kcal / 2000 - SLOT_SHARE[item.slot])).toBeLessThan(0.05)
  })

  it('vegetariano: niente carne né pesce', () => {
    for (const target of TARGETS) {
      for (const day of buildDietWeek(target, { vegetarian: true })) {
        for (const i of day.items) expect(isVegetarian(RECIPES.find((r) => r.id === i.recipeId)!), i.recipeId).toBe(true)
      }
    }
  })

  it('le scelte dell’utente vengono rispettate e il resto si riadatta ai totali', () => {
    const day = buildDietDay(2000, {}, { dinner: 'caprese', breakfast: 'oat_porridge' })
    expect(day.items.find((i) => i.slot === 'dinner')?.recipeId).toBe('caprese')
    expect(day.items.find((i) => i.slot === 'breakfast')?.recipeId).toBe('oat_porridge')
    expect(Math.abs(day.kcal - 2000) / 2000).toBeLessThanOrEqual(0.05)
  })

  it('una scelta per il pasto sbagliato o inesistente viene ignorata', () => {
    const day = buildDietDay(2000, {}, { dinner: 'oat_porridge', lunch: 'boh' })
    expect(day.items.find((i) => i.slot === 'dinner')?.recipeId).not.toBe('oat_porridge')
    expect(day.items.find((i) => i.slot === 'lunch')?.recipeId).not.toBe('boh')
  })

  it('chi mette massa riceve più proteine', () => {
    const avg = (dir?: 'gain') => buildDietWeek(2800, { direction: dir }).reduce((t, d) => t + d.protein, 0) / 7
    expect(avg('gain')).toBeGreaterThan(avg())
  })

  it('macro sommati correttamente', () => {
    const day = buildDietDay(1800)
    expect(day.protein).toBeCloseTo(day.items.reduce((t, i) => t + i.protein, 0), 0)
    expect(day.carbs).toBeGreaterThan(0)
    expect(day.fat).toBeGreaterThan(0)
  })
})

describe('dieta della settimana', () => {
  it('sette giorni, ognuno vicino all’obiettivo', () => {
    const week = buildDietWeek(1700)
    expect(week).toHaveLength(7)
    for (const d of week) expect(Math.abs(d.kcal - 1700) / 1700).toBeLessThanOrEqual(0.05)
  })

  it('i pasti cambiano da un giorno all’altro (nessuna ricetta uguale due giorni di fila)', () => {
    for (const slot of SLOTS) {
      const ids = buildDietWeek(2000).map((d) => d.items.find((i) => i.slot === slot)!.recipeId)
      for (let i = 1; i < ids.length; i++) expect(ids[i], slot).not.toBe(ids[i - 1])
    }
  })

  it('a pranzo e a cena non si ripete la stessa ricetta nella settimana', () => {
    for (const slot of ['lunch', 'dinner'] as const) {
      const ids = buildDietWeek(2000).map((d) => d.items.find((i) => i.slot === slot)!.recipeId)
      expect(new Set(ids).size).toBe(7)
    }
  })

  it('il seme cambia il giro; stesso seme = stessa settimana', () => {
    const a = buildDietWeek(2000, {}, 0).map((d) => d.items.map((i) => i.recipeId).join())
    const b = buildDietWeek(2000, {}, 1).map((d) => d.items.map((i) => i.recipeId).join())
    expect(a).not.toEqual(b)
    expect(buildDietWeek(2000, {}, 0).map((d) => d.items.map((i) => i.recipeId).join())).toEqual(a)
  })
})

describe('alternative ("scegli tu")', () => {
  it('tutte le ricette del pasto, dalla più vicina alle calorie', () => {
    const alts = alternativesFor('lunch', 2000)
    expect(alts).toHaveLength(RECIPES.filter((r) => r.slot === 'lunch').length)
    expect(alts.every((a) => a.slot === 'lunch')).toBe(true)
    const diff = (k: number) => Math.abs(k - 700)
    expect(diff(alts[0].kcal)).toBeLessThanOrEqual(diff(alts[alts.length - 1].kcal) + 200)
  })

  it('con i vegetariani solo piatti vegetariani', () => {
    for (const a of alternativesFor('dinner', 2000, { vegetarian: true })) expect(isVegetarian(RECIPES.find((r) => r.id === a.recipeId)!)).toBe(true)
  })
})

describe('proteinGoal', () => {
  it('1,6 g/kg, 1,8 per chi mette massa', () => {
    expect(proteinGoal(70, 'lose')).toBe(112)
    expect(proteinGoal(70, 'gain')).toBe(126)
  })
})

describe('pasti a scelta (da 1 a 4)', () => {
  const total = (d: { kcal: number }) => d.kcal

  it('senza colazione né spuntino: due pasti abbondanti, il totale resta quello', () => {
    const day = buildDietDay(1700, { slots: ['lunch', 'dinner'] })
    expect(day.items.map((i) => i.slot)).toEqual(['lunch', 'dinner'])
    expect(Math.abs(total(day) - 1700) / 1700).toBeLessThanOrEqual(0.05)
    // le quote si rinormalizzano: pranzo 35/65, cena 30/65
    expect(slotShare('lunch', { slots: ['lunch', 'dinner'] })).toBeCloseTo(0.35 / 0.65, 5)
    expect(slotShare('breakfast', { slots: ['lunch', 'dinner'] })).toBe(0)
  })

  it('un solo pasto abbondante: si compone con più piatti ("A + B")', () => {
    for (const target of [1500, 1700, 2200, 3000]) {
      const day = buildDietDay(target, { slots: ['dinner'] })
      expect(day.items).toHaveLength(1)
      const meal = day.items[0]
      expect(Math.abs(meal.kcal - target) / target, `${target}: ${meal.kcal}`).toBeLessThanOrEqual(0.06)
      expect(meal.recipeIds.length).toBe(dishesFor(target))
      expect(meal.recipeIds.length).toBeGreaterThan(1)
      expect(new Set(meal.recipeIds).size).toBe(meal.recipeIds.length)
      if (meal.recipeIds.length > 1) expect(meal.name).toContain(' + ')
    }
  })

  it('quanti piatti servono: massimo 900 kcal ciascuno, fino a 3', () => {
    expect(dishesFor(500)).toBe(1)
    expect(dishesFor(900)).toBe(1)
    expect(dishesFor(901)).toBe(2)
    expect(dishesFor(1700)).toBe(2)
    expect(dishesFor(2800)).toBe(3)
    expect(dishesFor(6000)).toBe(3) // non più di tre piatti
  })

  it('i pasti normali restano un piatto solo', () => {
    for (const item of buildDietDay(2000).items) expect(item.recipeIds).toHaveLength(1)
  })

  it('nessun piatto ha una porzione esagerata', () => {
    for (const slots of [['dinner'], ['lunch', 'dinner'], ['breakfast', 'lunch', 'dinner']] as const) {
      for (const target of [1500, 2500, 3500]) {
        for (const item of buildDietDay(target, { slots }).items) {
          expect(item.scale).toBeLessThanOrEqual(MAX_SCALE)
          expect(item.scale).toBeGreaterThanOrEqual(MIN_SCALE)
        }
      }
    }
  })

  it('vegetariano anche con un solo pasto abbondante', () => {
    const day = buildDietDay(2000, { slots: ['lunch'], vegetarian: true })
    for (const id of day.items[0].recipeIds) expect(isVegetarian(RECIPES.find((r) => r.id === id)!)).toBe(true)
  })

  it('nessun pasto scelto = tutti e quattro', () => {
    expect(activeSlots({ slots: [] })).toEqual(['breakfast', 'lunch', 'snack', 'dinner'])
    expect(activeSlots()).toEqual(['breakfast', 'lunch', 'snack', 'dinner'])
    expect(activeSlots({ slots: ['dinner', 'breakfast'] })).toEqual(['breakfast', 'dinner']) // sempre nell'ordine della giornata
  })

  it('il piatto scelto per un pasto abbondante è il principale', () => {
    const day = buildDietDay(1800, { slots: ['dinner'] }, { dinner: 'caprese' })
    expect(day.items[0].recipeId).toBe('caprese')
    expect(day.items[0].recipeIds[0]).toBe('caprese')
  })

  it('la settimana con due pasti: ogni giorno vicino all’obiettivo e con i soli pasti scelti', () => {
    for (const d of buildDietWeek(1900, { slots: ['lunch', 'dinner'] })) {
      expect(d.items.map((i) => i.slot)).toEqual(['lunch', 'dinner'])
      expect(Math.abs(d.kcal - 1900) / 1900).toBeLessThanOrEqual(0.06)
    }
  })

  it('le alternative usano la quota giusta (un pasto da solo vale tutto il giorno)', () => {
    const alone = alternativesFor('dinner', 1800, { slots: ['dinner'] })
    const normal = alternativesFor('dinner', 1800)
    expect(Math.max(...alone.map((a) => a.kcal))).toBeGreaterThan(Math.max(...normal.map((a) => a.kcal)))
  })

  it('l’elenco degli ingredienti di un pasto composto sta nel limite del database (20)', () => {
    for (const target of [2500, 3200]) expect(buildDietDay(target, { slots: ['dinner'] }).items[0].ingredients.length).toBeLessThanOrEqual(20)
  })
})
