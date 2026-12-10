import { describe, expect, it } from 'vitest'
import { CATALOG } from '../plan/catalog.ts'
import { CAMERA_EXERCISES, DEMOS, DEMO_FOR_EXERCISE, VIEW, blend, demoFor, figureOf, joint, poseAt, videoSearchUrl, type Pt } from './demos.ts'

const d = (a: Pt, b: Pt) => Math.hypot(b[0] - a[0], b[1] - a[1])

describe('joint (gomiti e ginocchia)', () => {
  it('le lunghezze dei due segmenti restano quelle dell’arto', () => {
    const k = joint([0, 0], [14, 0], 10, 10, [0, -1])
    expect(d([0, 0], k)).toBeCloseTo(10, 5)
    expect(d(k, [14, 0])).toBeCloseTo(10, 5)
  })

  it('sceglie il lato indicato', () => {
    expect(joint([0, 0], [14, 0], 10, 10, [0, -1])[1]).toBeLessThan(0)
    expect(joint([0, 0], [14, 0], 10, 10, [0, 1])[1]).toBeGreaterThan(0)
  })

  it('se i punti sono troppo lontani l’arto si distende (senza errori)', () => {
    const k = joint([0, 0], [100, 0], 10, 10, [0, 1])
    expect(Number.isFinite(k[0]) && Number.isFinite(k[1])).toBe(true)
    expect(d([0, 0], k)).toBeCloseTo(10, 3)
  })

  it('punti coincidenti non producono NaN', () => {
    const k = joint([5, 5], [5, 5], 10, 10, [1, 0])
    expect(Number.isFinite(k[0]) && Number.isFinite(k[1])).toBe(true)
  })
})

describe('esempi animati', () => {
  const all = Object.values(DEMOS)

  it('ogni esempio ha almeno due pose, titolo e spiegazione', () => {
    for (const demo of all) {
      expect(demo.frames.length, demo.id).toBeGreaterThanOrEqual(2)
      expect(demo.title).not.toBe('')
      expect(demo.caption.length).toBeGreaterThan(30)
      expect(demo.periodMs).toBeGreaterThan(500)
    }
  })

  it('tutti i punti del corpo restano dentro il disegno, in ogni istante del movimento', () => {
    for (const demo of all) {
      for (let ms = 0; ms < demo.periodMs; ms += demo.periodMs / 40) {
        const fig = figureOf(demo, poseAt(demo, ms))
        for (const [name, p] of Object.entries(fig)) {
          if (!p) continue
          expect(p[0], `${demo.id} ${name}`).toBeGreaterThanOrEqual(0)
          expect(p[0], `${demo.id} ${name}`).toBeLessThanOrEqual(VIEW.width)
          expect(p[1], `${demo.id} ${name}`).toBeGreaterThanOrEqual(0)
          expect(p[1], `${demo.id} ${name}`).toBeLessThanOrEqual(VIEW.height)
        }
      }
    }
  })

  it('i piedi e le mani non sprofondano sotto il pavimento', () => {
    for (const demo of all) {
      for (const f of demo.frames) {
        expect(f.ankle[1], demo.id).toBeLessThanOrEqual(VIEW.floor)
        expect(f.wrist[1], demo.id).toBeLessThanOrEqual(VIEW.floor)
      }
    }
  })

  it('le lunghezze di braccia e gambe non cambiano durante il movimento (quando sono raggiungibili)', () => {
    for (const demo of all) {
      for (let ms = 0; ms < demo.periodMs; ms += demo.periodMs / 20) {
        const pose = poseAt(demo, ms)
        const fig = figureOf(demo, pose)
        expect(d(fig.shoulder, fig.elbow), `${demo.id} omero`).toBeCloseTo(demo.arm[0], 3)
        expect(d(fig.hip, fig.knee), `${demo.id} coscia`).toBeCloseTo(demo.leg[0], 3)
      }
    }
  })

  it('il movimento ritorna al punto di partenza (loop senza scatti)', () => {
    for (const demo of all) {
      const start = poseAt(demo, 0)
      const end = poseAt(demo, demo.periodMs - 0.001)
      expect(d(start.hip, end.hip), demo.id).toBeLessThan(0.1)
      expect(d(start.wrist, end.wrist), demo.id).toBeLessThan(0.1)
    }
  })

  it('il movimento si vede davvero: tra le due pose cambia qualcosa di significativo', () => {
    for (const demo of all) {
      const a = poseAt(demo, 0)
      const b = poseAt(demo, demo.periodMs / 2)
      const moved = d(a.shoulder, b.shoulder) + d(a.hip, b.hip) + d(a.ankle, b.ankle) + d(a.wrist, b.wrist) + (a.ankle2 && b.ankle2 ? d(a.ankle2, b.ankle2) : 0)
      // il plank è una tenuta: si muove solo di respiro
      expect(moved, demo.id).toBeGreaterThan(demo.id === 'plank' ? 1 : 6)
    }
  })

  it('squat e piegamenti: il ginocchio va avanti / il gomito indietro', () => {
    const squat = DEMOS.squat
    const down = figureOf(squat, squat.frames[1])
    expect(down.knee[0]).toBeGreaterThan(down.hip[0])
    const push = DEMOS.pushup
    const pd = figureOf(push, push.frames[1])
    expect(pd.elbow[0]).toBeLessThan(pd.shoulder[0])
  })

  it('blend agli estremi', () => {
    const a = DEMOS.squat.frames[0]
    const b = DEMOS.squat.frames[1]
    expect(blend(a, b, 0).hip).toEqual(a.hip)
    expect(blend(a, b, 1).hip).toEqual(b.hip)
  })
})

describe('collegamento con gli esercizi', () => {
  it('ogni esercizio della telecamera ha un esempio', () => {
    for (const id of CAMERA_EXERCISES) expect(demoFor(id), id).not.toBeNull()
  })

  it('i riferimenti puntano a esempi che esistono', () => {
    for (const [ex, demo] of Object.entries(DEMO_FOR_EXERCISE)) expect(DEMOS[demo], `${ex} → ${demo}`).toBeDefined()
  })

  it('gli esercizi del catalogo che hanno un esempio lo trovano; gli altri no', () => {
    const withDemo = CATALOG.filter((e) => demoFor(e.id))
    expect(withDemo.length).toBeGreaterThan(15)
    expect(demoFor('inesistente')).toBeNull()
  })
})

describe('video', () => {
  it('la ricerca su YouTube è ben formata', () => {
    const url = videoSearchUrl('Piegamenti diamante')
    expect(url).toMatch(/^https:\/\/www\.youtube\.com\/results\?search_query=/)
    expect(decodeURIComponent(url.split('=')[1])).toBe('Piegamenti diamante esecuzione corretta tutorial')
  })
})
