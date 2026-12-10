import { describe, expect, it } from 'vitest'
import {
  buildTimeline,
  COUNTDOWN_SECONDS,
  cuesBetween,
  currentRep,
  DEFAULT_OPTIONS,
  describeDuration,
  introText,
  nextSegmentStart,
  progressAt,
  READY_SECONDS,
  repSeconds,
  segmentIndexAt,
  SWITCH_SECONDS,
  totalSets,
  whereAt,
  type CoachItem,
} from './plan.ts'

const pushup: CoachItem = { exercise: 'pushup', label: 'Piegamenti', kind: 'reps', sets: 3, amount: 12, perSide: false, trackAs: 'pushup' }
const plank: CoachItem = { exercise: 'plank', label: 'Plank', kind: 'hold', sets: 2, amount: 30, perSide: false, trackAs: 'plank' }
const lunge: CoachItem = { exercise: 'reverse_lunge', label: 'Affondi indietro', kind: 'reps', sets: 2, amount: 6, perSide: true, trackAs: 'lunge' }

const kinds = (items: CoachItem[], opts = DEFAULT_OPTIONS) => buildTimeline(items, opts).segments.map((s) => s.kind)

describe('ordine dei tratti', () => {
  it('un esercizio, tre serie: posizionati, (3-2-1, lavoro, pausa) per serie, "in posizione" prima delle serie dopo la prima', () => {
    expect(kinds([pushup])).toEqual([
      'prepare',
      'countdown', 'work', 'rest',
      'ready', 'countdown', 'work', 'rest',
      'ready', 'countdown', 'work',
    ])
  })

  it('con due esercizi dopo l’ultima serie del primo c’è la pausa e poi il nuovo "posizionati"', () => {
    const k = kinds([plank, pushup])
    const firstRest = k.indexOf('rest')
    expect(k.slice(0, firstRest + 1)).toEqual(['prepare', 'countdown', 'work', 'rest'])
    const exerciseEnd = buildTimeline([plank, pushup]).segments.filter((s) => s.kind === 'rest' && s.exerciseEnd)
    expect(exerciseEnd).toHaveLength(1)
    expect(exerciseEnd[0].item).toBe(0)
    expect(k.at(-1)).toBe('work') // l'allenamento finisce con l'ultima serie, senza pausa inutile
  })

  it('esercizi per lato: ogni serie ha due metà con il cambio lato in mezzo', () => {
    const k = kinds([{ ...lunge, sets: 1 }])
    expect(k).toEqual(['prepare', 'countdown', 'work', 'switch', 'countdown', 'work'])
    const tl = buildTimeline([{ ...lunge, sets: 1 }])
    expect(tl.segments.filter((s) => s.kind === 'work').map((s) => s.side)).toEqual([0, 1])
  })

  it('nessun esercizio: nessun tratto, durata zero', () => {
    const tl = buildTimeline([])
    expect(tl.segments).toEqual([])
    expect(tl.total).toBe(0)
    expect(segmentIndexAt(tl, 0)).toBe(-1)
  })
})

describe('tempi', () => {
  it('i tratti sono contigui e la somma è la durata totale', () => {
    const tl = buildTimeline([pushup, plank, lunge])
    let at = 0
    for (const s of tl.segments) {
      expect(s.start).toBeCloseTo(at, 5)
      at += s.duration
    }
    expect(tl.total).toBeCloseTo(at, 5)
  })

  it('piegamenti 3×12, ritmo normale: 12 ripetizioni × 3 s = 36 s di lavoro per serie', () => {
    const tl = buildTimeline([pushup])
    const work = tl.segments.filter((s) => s.kind === 'work')
    expect(work.map((s) => s.duration)).toEqual([36, 36, 36])
    // 10 s per posizionarsi + 3 × (3 s di 3-2-1 + 36 s) + 2 pause da 30 s + 2 "in posizione" da 5 s
    expect(tl.total).toBe(10 + 3 * (COUNTDOWN_SECONDS + 36) + 2 * 30 + 2 * READY_SECONDS)
  })

  it('il ritmo cambia la durata: lento > normale > veloce', () => {
    const total = (tempo: 'slow' | 'normal' | 'fast') => buildTimeline([pushup], { ...DEFAULT_OPTIONS, tempo }).total
    expect(total('slow')).toBeGreaterThan(total('normal'))
    expect(total('normal')).toBeGreaterThan(total('fast'))
    expect(repSeconds(pushup, 'slow')).toBe(4)
    expect(repSeconds(pushup, 'fast')).toBe(2)
  })

  it('più recupero = allenamento più lungo, di quanto serve', () => {
    const a = buildTimeline([pushup], { ...DEFAULT_OPTIONS, restSeconds: 30 }).total
    const b = buildTimeline([pushup], { ...DEFAULT_OPTIONS, restSeconds: 60 }).total
    expect(b - a).toBe(2 * 30)
  })

  it('il tempo per posizionarsi si regola', () => {
    const tl = buildTimeline([pushup], { ...DEFAULT_OPTIONS, positionSeconds: 20 })
    expect(tl.segments[0]).toMatchObject({ kind: 'prepare', duration: 20 })
  })

  it('valori assurdi vengono riportati a minimi sensati', () => {
    const tl = buildTimeline([pushup], { tempo: 'normal', restSeconds: -5, positionSeconds: 0 })
    expect(tl.segments[0].duration).toBe(3)
    expect(tl.segments.find((s) => s.kind === 'rest')?.duration).toBe(5)
  })

  it('esercizi alternati veloci (scalatore) vanno a ritmo ridotto, mai sotto il minimo', () => {
    expect(repSeconds({ exercise: 'mountain_climber' }, 'normal')).toBe(1.8)
    expect(repSeconds({ exercise: 'mountain_climber' }, 'fast')).toBe(1.2)
  })

  it('lo scatto dei lati: il cambio lato dura quanto previsto', () => {
    const tl = buildTimeline([{ ...lunge, sets: 1 }])
    expect(tl.segments.find((s) => s.kind === 'switch')?.duration).toBe(SWITCH_SECONDS)
  })

  it('"circa 24 minuti" e "circa 1 minuto"', () => {
    expect(describeDuration(24 * 60 + 10)).toBe('circa 24 minuti')
    expect(describeDuration(10)).toBe('circa 1 minuto')
  })
})

describe('cosa dice la voce', () => {
  const tl = buildTimeline([pushup, plank])
  const all = (from = 0, to = tl.total + 1) => cuesBetween(tl, from, to)

  it('apre dicendo l’esercizio, le serie e quanto tempo hai per posizionarti', () => {
    expect(all()[0]).toBe('Cominciamo. Primo esercizio: Piegamenti, 3 serie da 12 ripetizioni. Hai 10 secondi per posizionarti.')
    expect(introText(plank, 1, 10)).toMatch(/^Prossimo esercizio: Plank, 2 serie da 30 secondi/)
    expect(introText(pushup, 0, 5)).toBe('Piegamenti. Posizionati.')
  })

  it('poi 3, 2, 1, Vai e i numeri da 1 a 12', () => {
    const say = all(0, 10 + COUNTDOWN_SECONDS + 36)
    expect(say.slice(0, 6)).toEqual(['Cominciamo. Primo esercizio: Piegamenti, 3 serie da 12 ripetizioni. Hai 10 secondi per posizionarti.', 'Cinque secondi', 'tre', 'due', 'uno', 'Vai!'])
    const numbers = say.filter((s) => /^\d+$/.test(s))
    expect(numbers).toEqual(Array.from({ length: 12 }, (_, i) => String(i + 1)))
  })

  it('i numeri cadono a ogni ripetizione e prima della fine del lavoro', () => {
    const work = tl.segments.find((s) => s.kind === 'work')!
    const ats = work.cues.filter((c) => /^\d+$/.test(c.say)).map((c) => c.at)
    expect(ats[0]).toBe(1)
    expect(ats[1] - ats[0]).toBe(3)
    expect(ats.at(-1)!).toBeLessThan(work.duration)
  })

  it('finite le ripetizioni dice che è ora di riposare, con la durata', () => {
    const rest = tl.segments.find((s) => s.kind === 'rest')!
    expect(rest.cues[0].say).toBe('Ottimo! Pausa di 30 secondi.')
    expect(rest.cues[1]).toEqual({ at: 20, say: 'Dieci secondi' })
  })

  it('quando la pausa finisce: serie e "in posizione", poi di nuovo 3, 2, 1', () => {
    const ready = tl.segments.filter((s) => s.kind === 'ready')[0]
    expect(ready.cues[0].say).toBe('Serie 2 di 3. In posizione.')
    const idx = tl.segments.indexOf(ready)
    expect(tl.segments[idx + 1].kind).toBe('countdown')
  })

  it('a fine esercizio dice "esercizio finito" e poi presenta il prossimo', () => {
    const exerciseEnd = tl.segments.find((s) => s.kind === 'rest' && s.exerciseEnd)!
    expect(exerciseEnd.cues[0].say).toBe('Esercizio finito! Pausa di 30 secondi.')
    const next = tl.segments[tl.segments.indexOf(exerciseEnd) + 1]
    expect(next.kind).toBe('prepare')
    expect(next.cues[0].say).toMatch(/^Prossimo esercizio: Plank/)
  })

  it('plank: i secondi ogni 10 e il conto alla rovescia finale', () => {
    const hold = tl.segments.find((s) => s.kind === 'work' && s.item === 1)!
    expect(hold.duration).toBe(30)
    expect(hold.cues.map((c) => c.say)).toEqual(['Vai! Tieni la posizione.', '10 secondi', '20 secondi', 'tre', 'due', 'uno'])
    expect(hold.cues.at(-1)!.at).toBe(29)
  })

  it('esercizi per lato: dice quale lato e il cambio', () => {
    const t = buildTimeline([{ ...lunge, sets: 1 }])
    const say = cuesBetween(t, 0, t.total + 1)
    expect(say).toContain('Vai! Lato destro.')
    expect(say).toContain('Cambia lato. Ora il sinistro.')
    expect(say).toContain('Vai! Lato sinistro.')
  })

  it('ogni frase viene detta una volta sola anche se il controllo del tempo è a scatti', () => {
    const once = cuesBetween(tl, 0, tl.total + 1)
    const stepped: string[] = []
    for (let t = 0; t < tl.total + 1; t += 0.7) stepped.push(...cuesBetween(tl, t, Math.min(t + 0.7, tl.total + 1)))
    expect(stepped).toEqual(once)
  })
})

describe('dove sono e cosa ho fatto', () => {
  const tl = buildTimeline([pushup, plank])

  it('segmentIndexAt trova il tratto, e -1 a fine allenamento', () => {
    expect(segmentIndexAt(tl, 0)).toBe(0)
    expect(segmentIndexAt(tl, 9.9)).toBe(0)
    expect(segmentIndexAt(tl, 10)).toBe(1)
    expect(segmentIndexAt(tl, tl.total)).toBe(-1)
    expect(whereAt(tl, 12)?.segment.kind).toBe('countdown')
  })

  it('"Salta" / "Sono pronto" porta all’inizio del tratto dopo', () => {
    expect(nextSegmentStart(tl, 3)).toBe(10)
    expect(nextSegmentStart(tl, 10.5)).toBe(13)
    expect(nextSegmentStart(tl, tl.total)).toBe(tl.total)
  })

  it('a fine allenamento tutto è fatto', () => {
    const done = progressAt(tl, tl.total)
    expect(done[0]).toMatchObject({ reps: 36, sets: 3 })
    expect(done[1]).toMatchObject({ reps: 0, seconds: 60, sets: 2 })
    expect(done[0].seconds).toBe(108)
  })

  it('fermandosi a metà conta solo le ripetizioni già dette', () => {
    const work = tl.segments.find((s) => s.kind === 'work')!
    // 1ª serie: numeri a 1, 4, 7, 10… secondi dopo il via. A 8 s sono detti 1, 2, 3 (a 1, 4, 7)
    const done = progressAt(tl, work.start + 8)
    expect(done[0].reps).toBe(3)
    expect(done[0].sets).toBe(0)
    expect(currentRep(work, work.start + 8)).toBe(3)
    expect(progressAt(tl, 5)[0]).toEqual({ reps: 0, seconds: 0, sets: 0 })
  })

  it('esercizi per lato: serie completa solo dopo il secondo lato; le ripetizioni sommano i due lati', () => {
    const t = buildTimeline([{ ...lunge, sets: 1 }])
    const works = t.segments.filter((s) => s.kind === 'work')
    expect(progressAt(t, works[0].start + works[0].duration + 0.1)[0]).toMatchObject({ reps: 6, sets: 0 })
    expect(progressAt(t, t.total)[0]).toMatchObject({ reps: 12, sets: 1 })
  })

  it('totalSets', () => {
    expect(totalSets([pushup, plank, lunge])).toBe(7)
  })
})
