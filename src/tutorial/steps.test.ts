import { describe, expect, it } from 'vitest'
import { DEMOS } from '../exercises/demos.ts'
import { markTutorialDoneHere, TUTORIAL_STEPS, TUTORIAL_VERSION, tutorialDoneHere, type Store } from './steps.ts'

const memory = (): Store => {
  const m = new Map<string, string>()
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v) }
}

describe('contenuto del tutorial', () => {
  it('versione intera positiva, almeno 6 passi con id unici e testi pieni', () => {
    expect(Number.isInteger(TUTORIAL_VERSION) && TUTORIAL_VERSION >= 1).toBe(true)
    expect(TUTORIAL_STEPS.length).toBeGreaterThanOrEqual(6)
    expect(new Set(TUTORIAL_STEPS.map((s) => s.id)).size).toBe(TUTORIAL_STEPS.length)
    for (const s of TUTORIAL_STEPS) {
      expect(s.title.length, s.id).toBeGreaterThan(5)
      expect(s.body.length, s.id).toBeGreaterThanOrEqual(2)
      for (const p of s.body) expect(p.length, s.id).toBeGreaterThan(20)
    }
  })

  it('i passi con esempi usano esempi che esistono', () => {
    for (const s of TUTORIAL_STEPS) if (s.art.kind === 'demos') for (const id of s.art.ids) expect(DEMOS[id], `${s.id}: ${id}`).toBeDefined()
  })

  it('parla di tutte le parti dell’app', () => {
    const text = TUTORIAL_STEPS.map((s) => s.title + ' ' + s.body.join(' ')).join(' ').toLowerCase()
    for (const word of ['telecamera', 'punti', 'piano', 'dieta', 'pesat', 'amici', 'privacy', 'whatsapp']) expect(text, word).toContain(word)
  })
})

describe('memoria sul telefono', () => {
  it('ricorda per account e per versione', () => {
    const s = memory()
    expect(tutorialDoneHere('u1', 1, s)).toBe(false)
    markTutorialDoneHere('u1', 1, s)
    expect(tutorialDoneHere('u1', 1, s)).toBe(true)
    expect(tutorialDoneHere('u2', 1, s)).toBe(false) // altro account sullo stesso telefono
    expect(tutorialDoneHere('u1', 2, s)).toBe(false) // nuova versione del tutorial
  })

  it('senza memoria disponibile non si rompe', () => {
    expect(tutorialDoneHere('u1', 1, null)).toBe(false)
    expect(() => markTutorialDoneHere('u1', 1, null)).not.toThrow()
  })
})
