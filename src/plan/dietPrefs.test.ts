import { describe, expect, it } from 'vitest'
import { isoDay, loadDietPrefs, saveDietPrefs, weekMonday, weekSeed, type DietPrefs, type Store } from './dietPrefs.ts'

const memory = (initial?: string): Store & { raw: () => string | null } => {
  let v: string | null = initial ?? null
  return { getItem: () => v, setItem: (_k, val) => void (v = val), raw: () => v }
}

describe('scelte della dieta', () => {
  it('senza nulla di salvato: valori di partenza', () => {
    const start = { vegetarian: false, slots: ['breakfast', 'lunch', 'snack', 'dinner'], picks: {}, eaten: {} }
    expect(loadDietPrefs(memory())).toEqual(start)
    expect(loadDietPrefs(null)).toEqual(start)
  })

  it('salva e rilegge', () => {
    const s = memory()
    const prefs: DietPrefs = { vegetarian: true, slots: ['lunch', 'dinner'], picks: { '2026-12-10': { dinner: 'caprese' } }, eaten: { '2026-12-10': ['breakfast', 'lunch'] } }
    saveDietPrefs(prefs, '2026-12-10', s)
    expect(loadDietPrefs(s)).toEqual(prefs)
  })

  it('dati rovinati o strani vengono ignorati, senza rompere nulla', () => {
    expect(loadDietPrefs(memory('non json')).slots).toHaveLength(4)
    expect(loadDietPrefs(memory('[]')).vegetarian).toBe(false)
    const weird = JSON.stringify({ vegetarian: 'sì', picks: { oggi: { dinner: 'x' }, '2026-12-10': { cena: 'x', dinner: 5, lunch: 'pasta_tomato' } }, eaten: { '2026-12-10': ['lunch', 'boh', 3] } })
    expect(loadDietPrefs(memory(weird))).toEqual({ vegetarian: false, slots: ['breakfast', 'lunch', 'snack', 'dinner'], picks: { '2026-12-10': { lunch: 'pasta_tomato' } }, eaten: { '2026-12-10': ['lunch'] } })
  })

  it('i pasti scelti: validi, in ordine e mai vuoti', () => {
    expect(loadDietPrefs(memory(JSON.stringify({ slots: ['dinner', 'lunch', 'boh'] }))).slots).toEqual(['lunch', 'dinner'])
    expect(loadDietPrefs(memory(JSON.stringify({ slots: [] }))).slots).toHaveLength(4)
    expect(loadDietPrefs(memory(JSON.stringify({ slots: 'lunch' }))).slots).toHaveLength(4)
    expect(loadDietPrefs(memory(JSON.stringify({ slots: ['dinner'] }))).slots).toEqual(['dinner'])
  })

  it('dimentica i giorni vecchi di più di 14 giorni', () => {
    const s = memory()
    saveDietPrefs({ vegetarian: false, slots: ['dinner'], picks: { '2026-11-01': { lunch: 'a' }, '2026-12-05': { lunch: 'b' } }, eaten: { '2026-11-01': ['lunch'] } }, '2026-12-10', s)
    const back = loadDietPrefs(s)
    expect(Object.keys(back.picks)).toEqual(['2026-12-05'])
    expect(back.eaten).toEqual({})
  })
})

describe('date', () => {
  it('isoDay usa l’ora locale', () => {
    expect(isoDay(new Date(2026, 11, 9, 23, 59))).toBe('2026-12-09')
    expect(isoDay(new Date(2027, 0, 1, 0, 1))).toBe('2027-01-01')
  })

  it('weekMonday: il lunedì della settimana (la domenica è l’ultimo giorno)', () => {
    expect(isoDay(weekMonday(new Date(2026, 11, 10)))).toBe('2026-12-07') // giovedì
    expect(isoDay(weekMonday(new Date(2026, 11, 13)))).toBe('2026-12-07') // domenica
    expect(isoDay(weekMonday(new Date(2026, 11, 14)))).toBe('2026-12-14') // lunedì
  })

  it('weekSeed: cambia ogni settimana, stesso valore dentro la settimana', () => {
    expect(weekSeed(new Date(2026, 11, 7))).toBe(weekSeed(new Date(2026, 11, 13)))
    expect(weekSeed(new Date(2026, 11, 14))).toBe(weekSeed(new Date(2026, 11, 7)) + 1)
  })
})
