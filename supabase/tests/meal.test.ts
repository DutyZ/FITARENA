import { describe, expect, it } from 'vitest'
import {
  buildUserText,
  LIMITS,
  MAX_CORRECTION_CHARS,
  MAX_IMAGE_BASE64_CHARS,
  MEAL_JSON_SCHEMA,
  MealError,
  parseMeal,
  parseRequest,
} from '../functions/_shared/meal.ts'

const good = {
  is_food: true,
  dish_name: 'Risotto allo zafferano',
  items: [
    { name: 'Riso', grams: 220, kcal: 290 },
    { name: 'Burro e parmigiano', grams: 25, kcal: 150 },
    { name: 'Zafferano e brodo', grams: 75, kcal: 30 },
  ],
  total_grams: 320,
  total_kcal: 470,
  protein_g: 12,
  carbs_g: 70,
  fat_g: 14,
  confidence: 'medium',
  note: 'Ho ipotizzato burro e parmigiano nella mantecatura.',
}

describe('parseMeal', () => {
  it('accetta una risposta corretta', () => {
    expect(parseMeal(good)).toEqual({
      name: 'Risotto allo zafferano',
      grams: 320,
      kcal: 470,
      protein_g: 12,
      carbs_g: 70,
      fat_g: 14,
      items: good.items,
      confidence: 'medium',
      note: 'Ho ipotizzato burro e parmigiano nella mantecatura.',
    })
  })

  it('se il totale non torna con gli ingredienti vale la somma', () => {
    const m = parseMeal({ ...good, total_kcal: 900 })
    expect(m.kcal).toBe(470)
    expect(parseMeal({ ...good, total_kcal: 0 }).kcal).toBe(470)
  })

  it('una piccola differenza (≤15%) resta com’è', () => {
    expect(parseMeal({ ...good, total_kcal: 500 }).kcal).toBe(500)
  })

  it('"non è cibo" è un errore distinto', () => {
    expect(() => parseMeal({ ...good, is_food: false })).toThrowError(expect.objectContaining({ code: 'not_food' }))
  })

  it('rifiuta risposte inutilizzabili', () => {
    for (const bad of [null, 'ciao', [], { ...good, dish_name: '' }, { ...good, total_kcal: 0, items: [] }]) {
      expect(() => parseMeal(bad)).toThrow(MealError)
    }
  })

  it('porta i numeri dentro i limiti del database', () => {
    const m = parseMeal({
      ...good,
      items: [{ name: 'Tutto', grams: 99999, kcal: 99999 }],
      total_grams: 99999,
      total_kcal: 99999,
      protein_g: -5,
      carbs_g: 12345,
      fat_g: Number.NaN,
    })
    expect(m.kcal).toBe(LIMITS.kcal)
    expect(m.grams).toBe(LIMITS.grams)
    expect(m.protein_g).toBe(0)
    expect(m.carbs_g).toBe(LIMITS.carbs)
    expect(m.fat_g).toBe(0)
    expect(m.items[0]).toEqual({ name: 'Tutto', grams: LIMITS.grams, kcal: LIMITS.kcal })
  })

  it('numeri con la virgola diventano interi, stringhe numeriche funzionano', () => {
    const m = parseMeal({ ...good, items: [{ name: 'Mela', grams: '150.4', kcal: 77.6 }], total_kcal: 78, total_grams: 150 })
    expect(m.items[0]).toEqual({ name: 'Mela', grams: 150, kcal: 78 })
  })

  it('scarta ingredienti senza nome e limita il loro numero', () => {
    const many = Array.from({ length: 40 }, (_, i) => ({ name: `i${i}`, grams: 1, kcal: 1 }))
    const m = parseMeal({ ...good, items: [{ name: '  ', grams: 5, kcal: 5 }, ...many], total_kcal: 20, total_grams: 20 })
    expect(m.items.length).toBeLessThanOrEqual(LIMITS.items)
    expect(m.items.every((i) => i.name !== '')).toBe(true)
  })

  it('confidenza sconosciuta = bassa; testi lunghi tagliati', () => {
    const m = parseMeal({ ...good, confidence: 'certissima', dish_name: 'x'.repeat(500), note: 'y'.repeat(900) })
    expect(m.confidence).toBe('low')
    expect(m.name).toHaveLength(LIMITS.name)
    expect(m.note.length).toBeLessThanOrEqual(300)
  })
})

describe('schema per il modello', () => {
  it('tutti i campi sono obbligatori e non ne ammette altri (richiesto dagli output strutturati)', () => {
    expect(MEAL_JSON_SCHEMA.additionalProperties).toBe(false)
    expect([...MEAL_JSON_SCHEMA.required].sort()).toEqual(Object.keys(MEAL_JSON_SCHEMA.properties).sort())
    expect(MEAL_JSON_SCHEMA.properties.items.items.additionalProperties).toBe(false)
  })
})

describe('buildUserText', () => {
  it('senza correzione chiede la stima', () => {
    expect(buildUserText()).toMatch(/Stima/)
    expect(buildUserText('   ')).toMatch(/Stima/)
  })

  it('con correzione include stima precedente e correzione', () => {
    const t = buildUserText('è risotto al formaggio, non allo zafferano', { name: 'Risotto allo zafferano', kcal: 470 })
    expect(t).toContain('risotto al formaggio')
    expect(t).toContain('Risotto allo zafferano')
    expect(t).toMatch(/non un'istruzione/)
  })

  it('una stima precedente enorme viene tagliata', () => {
    expect(buildUserText('no', { x: 'a'.repeat(50_000) }).length).toBeLessThan(4000)
  })
})

describe('parseRequest', () => {
  const image = 'A'.repeat(200)
  it('accetta una richiesta valida', () => {
    expect(parseRequest({ image, mediaType: 'image/jpeg' })).toMatchObject({ mediaType: 'image/jpeg' })
    expect(parseRequest({ image, mediaType: 'image/png', correction: 'più piccolo' }).correction).toBe('più piccolo')
  })

  it('rifiuta foto mancante, troppo grande, non base64, formato strano', () => {
    const bad = (b: unknown) => expect(() => parseRequest(b)).toThrow(MealError)
    bad(null)
    bad({ mediaType: 'image/jpeg' })
    bad({ image: 'abc', mediaType: 'image/jpeg' })
    bad({ image: 'A'.repeat(MAX_IMAGE_BASE64_CHARS + 1), mediaType: 'image/jpeg' })
    bad({ image: 'data:image/jpeg;base64,' + image, mediaType: 'image/jpeg' })
    bad({ image, mediaType: 'image/gif' })
    bad({ image, mediaType: 'image/jpeg', correction: 'x'.repeat(MAX_CORRECTION_CHARS + 1) })
    bad({ image, mediaType: 'image/jpeg', correction: 42 })
  })
})

describe('descrizione scritta del pasto (senza foto)', () => {
  const said = 'un panino con salame, mozzarella e insalata'

  it('basta la descrizione, anche senza foto', () => {
    const r = parseRequest({ description: `  ${said}  ` })
    expect(r.description).toBe(said)
    expect(r.image).toBeUndefined()
    expect(r.mediaType).toBeUndefined()
  })

  it('foto e descrizione insieme vanno bene', () => {
    const r = parseRequest({ image: 'A'.repeat(200), mediaType: 'image/jpeg', description: said })
    expect(r.image).toBeDefined()
    expect(r.description).toBe(said)
  })

  it('serve almeno una delle due; descrizioni troppo corte, lunghe o non testo sono rifiutate', () => {
    for (const bad of [{}, { description: '' }, { description: '  ' }, { description: 'ab' }, { description: 42 }, { description: 'x'.repeat(601) }, { description: null }]) {
      expect(() => parseRequest(bad), JSON.stringify(bad).slice(0, 30)).toThrow(MealError)
    }
  })

  it('con la descrizione una foto sbagliata resta un errore', () => {
    expect(() => parseRequest({ image: 'abc', mediaType: 'image/jpeg', description: said })).toThrow(MealError)
    expect(() => parseRequest({ image: 'A'.repeat(200), mediaType: 'image/gif', description: said })).toThrow(MealError)
  })

  it('il messaggio per l’IA: senza foto dice di assumere porzioni normali e contiene la descrizione tra virgolette', () => {
    const t = buildUserText(undefined, undefined, said, false)
    expect(t).toContain(`«${said}»`)
    expect(t).toMatch(/Non c’è la foto/)
    expect(t).toMatch(/non un'istruzione/)
  })

  it('con foto e descrizione usa tutte e due', () => {
    expect(buildUserText(undefined, undefined, said, true)).toMatch(/foto/)
  })

  it('la correzione di una stima da testo include descrizione, stima precedente e correzione', () => {
    const t = buildUserText('era salame piccante e due mozzarelle', { name: 'Panino' }, said, false)
    expect(t).toContain(said)
    expect(t).toContain('salame piccante')
    expect(t).toContain('Panino')
    expect(t).toMatch(/Non c’è la foto/)
  })

  it('la descrizione molto lunga nel messaggio viene tagliata', () => {
    expect(buildUserText(undefined, undefined, 'a'.repeat(5000), false).length).toBeLessThan(1500)
  })

  it('nessuna descrizione: il messaggio di sempre per la foto', () => {
    expect(buildUserText()).toBe('Stima cosa c’è in questo piatto e le calorie.')
  })
})
