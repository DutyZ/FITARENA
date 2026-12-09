import { describe, expect, it } from 'vitest'
import { PUSHUP_CONFIG } from './config.ts'
import { RepCounter, type RepPhase } from './RepCounter.ts'
import { FRAME_MS, feed, holdAt, repAngles, TEST_RULES, toSamples } from './simulate.ts'

const newCounter = () => new RepCounter(TEST_RULES)

/** Mette il contatore in posizione "su" (braccia tese) e restituisce il tempo da cui proseguire. */
function ready(c: RepCounter): number {
  const samples = toSamples(holdAt(172, 5))
  feed(c, samples)
  return samples.length * FRAME_MS
}

describe('RepCounter — ripetizioni valide', () => {
  it('conta una ripetizione completa e corretta', () => {
    const c = newCounter()
    const t0 = ready(c)
    const results = feed(c, toSamples(repAngles({ top: 172, bottom: 85 }), { t0 }))
    expect(results).toHaveLength(1)
    expect(results[0].valid).toBe(true)
    expect(results[0].errors).toEqual([])
    expect(c.counts).toEqual({ valid: 1, rejected: 0, total: 1 })
  })

  it('conta più ripetizioni di fila', () => {
    const c = newCounter()
    let t0 = ready(c)
    for (let i = 0; i < 5; i++) {
      const angles = repAngles({ top: 172, bottom: 88 })
      feed(c, toSamples(angles, { t0 }))
      t0 += angles.length * FRAME_MS
    }
    expect(c.counts).toEqual({ valid: 5, rejected: 0, total: 5 })
  })

  it('attraversa le fasi waiting → up → down → rising → up', () => {
    const c = newCounter()
    const seen: RepPhase[] = [c.phase]
    const samples = [...toSamples(holdAt(172, 3)), ...toSamples(repAngles({ top: 172, bottom: 85 }), { t0: 200 })]
    for (const s of samples) {
      c.update(s)
      if (seen[seen.length - 1] !== c.phase) seen.push(c.phase)
    }
    expect(seen).toEqual(['waiting', 'up', 'down', 'rising', 'up'])
  })

  it('le soglie sono incluse: 100° in basso e 160° in alto sono validi', () => {
    const c = newCounter()
    const t0 = ready(c)
    const [r] = feed(c, toSamples(repAngles({ top: 172, bottom: 100, end: 160 }), { t0 }))
    expect(r.valid).toBe(true)
  })
})

describe('RepCounter — ripetizioni scartate', () => {
  it('non sei sceso abbastanza (gomito fermo a 115°)', () => {
    const c = newCounter()
    const t0 = ready(c)
    const [r] = feed(c, toSamples(repAngles({ top: 172, bottom: 115 }), { t0 }))
    expect(r.valid).toBe(false)
    expect(r.errors).toEqual(['not-deep-enough'])
    expect(r.minAngle).toBeCloseTo(115, 0)
    expect(c.counts).toEqual({ valid: 0, rejected: 1, total: 1 })
  })

  it('subito sopra la soglia (100,5°) è scartata', () => {
    const c = newCounter()
    const t0 = ready(c)
    const [r] = feed(c, toSamples(repAngles({ top: 172, bottom: 100.5 }), { t0 }))
    expect(r.errors).toEqual(['not-deep-enough'])
  })

  it('non hai esteso le braccia: risale solo a 140° e si ferma', () => {
    const c = newCounter()
    const t0 = ready(c)
    const angles = [...repAngles({ top: 172, bottom: 85, end: 140 }), ...holdAt(140, 40)]
    const results = feed(c, toSamples(angles, { t0 }))
    expect(results).toHaveLength(1)
    expect(results[0].errors).toEqual(['not-extended'])
    expect(c.counts.rejected).toBe(1)
    // dopo aver chiuso a metà strada si aspetta che le braccia si distendano prima di contare ancora
    expect(c.phase).toBe('waiting')
  })

  it('non hai esteso le braccia: riscende subito senza arrivare su, e la ripetizione dopo è valida', () => {
    const c = newCounter()
    const t0 = ready(c)
    const first = repAngles({ top: 172, bottom: 85, end: 145 }) // risale solo a 145°
    const second = repAngles({ top: 145, bottom: 85, end: 172 }) // riscende da lì, poi si estende
    const results = feed(c, toSamples([...first, ...second], { t0 }))
    expect(results.map((r) => r.valid)).toEqual([false, true])
    expect(results[0].errors).toEqual(['not-extended'])
    expect(c.counts).toEqual({ valid: 1, rejected: 1, total: 2 })
  })

  it('schiena troppo inarcata (bacino che cede di 30°)', () => {
    const c = newCounter()
    const t0 = ready(c)
    const [r] = feed(c, toSamples(repAngles({ top: 172, bottom: 85 }), { t0, dev: 30 }))
    expect(r.errors).toEqual(['back-arched'])
    expect(r.worst.sag).toBe(30)
  })

  it('bacino troppo alto (-35°)', () => {
    const c = newCounter()
    const t0 = ready(c)
    const [r] = feed(c, toSamples(repAngles({ top: 172, bottom: 85 }), { t0, dev: -35 }))
    expect(r.errors).toEqual(['hips-high'])
  })

  it('il corpo appena entro la tolleranza è valido (20° di cedimento)', () => {
    const c = newCounter()
    const t0 = ready(c)
    const [r] = feed(c, toSamples(repAngles({ top: 172, bottom: 85 }), { t0, dev: 20 }))
    expect(r.valid).toBe(true)
  })

  it('un errore di schiena anche solo in un punto della ripetizione la scarta', () => {
    const c = newCounter()
    const t0 = ready(c)
    const samples = toSamples(repAngles({ top: 172, bottom: 85 }), { t0 })
    samples[20].metrics = { sag: 28, pike: -28 } // un solo frame, in fondo
    const [r] = feed(c, samples)
    expect(r.errors).toEqual(['back-arched'])
  })

  it('più errori insieme sono tutti riportati, in ordine di importanza', () => {
    const c = newCounter()
    const t0 = ready(c)
    const [r] = feed(c, toSamples(repAngles({ top: 172, bottom: 118 }), { t0, dev: 30 }))
    expect(r.errors).toEqual(['not-deep-enough', 'back-arched'])
  })

  it("l'errore resta disponibile in lastRep", () => {
    const c = newCounter()
    const t0 = ready(c)
    expect(c.lastRep).toBeNull()
    feed(c, toSamples(repAngles({ top: 172, bottom: 120 }), { t0 }))
    expect(c.lastRep?.errors).toEqual(['not-deep-enough'])
  })
})

describe('RepCounter — cosa NON deve contare', () => {
  it('un tremolio in alto (172° → 145° → 172°) viene ignorato', () => {
    const c = newCounter()
    const t0 = ready(c)
    const results = feed(c, toSamples(repAngles({ top: 172, bottom: 145 }), { t0 }))
    expect(results).toEqual([])
    expect(c.counts.total).toBe(0)
  })

  it("oscillare attorno alla soglia di partenza non crea ripetizioni, e la ripetizione vera dopo conta una volta sola", () => {
    const c = newCounter()
    let t0 = ready(c)
    const jitter = [152, 148, 151, 147, 152, 149, 153, 148].map((a) => a)
    feed(c, toSamples(jitter, { t0 }))
    t0 += jitter.length * FRAME_MS
    expect(c.counts.total).toBe(0)
    feed(c, toSamples(repAngles({ top: 150, bottom: 85, end: 172 }), { t0 }))
    expect(c.counts).toEqual({ valid: 1, rejected: 0, total: 1 })
  })

  it('non conta nulla finché le braccia non sono state distese', () => {
    const c = newCounter()
    // parte dal basso (gomito a 90°) e risale solo a 150°: mai "su"
    const results = feed(c, toSamples([...holdAt(90, 5), ...repAngles({ top: 150, bottom: 90 })]))
    expect(results).toEqual([])
    expect(c.phase).toBe('waiting')
  })

  it('fuori posizione nulla viene contato, anche muovendo le braccia', () => {
    const c = newCounter()
    const results = feed(c, toSamples([...holdAt(172, 5), ...repAngles({ top: 172, bottom: 85 })], { inPosition: false }))
    expect(results).toEqual([])
    expect(c.phase).toBe('waiting')
  })

  it('uscire dalla posizione a metà ripetizione la annulla, senza contarla', () => {
    const c = newCounter()
    let t0 = ready(c)
    const down = toSamples(repAngles({ top: 172, bottom: 85 }).slice(0, 15), { t0 })
    feed(c, down)
    expect(c.phase).toBe('down')
    t0 += down.length * FRAME_MS
    const out = feed(c, toSamples(holdAt(100, 3), { t0, inPosition: false }))
    expect(out).toEqual([])
    expect(c.phase).toBe('waiting')
    expect(c.counts.total).toBe(0)
  })

  it('dopo un annullamento si riparte da zero distendendo le braccia', () => {
    const c = newCounter()
    let t0 = ready(c)
    feed(c, toSamples(holdAt(100, 3), { t0, inPosition: false }))
    t0 += 200
    feed(c, toSamples(holdAt(172, 3), { t0 }))
    t0 += 200
    feed(c, toSamples(repAngles({ top: 172, bottom: 85 }), { t0 }))
    expect(c.counts).toEqual({ valid: 1, rejected: 0, total: 1 })
  })
})

describe('RepCounter — stato', () => {
  it('reset azzera contatori, fase e ultima ripetizione', () => {
    const c = newCounter()
    const t0 = ready(c)
    feed(c, toSamples(repAngles({ top: 172, bottom: 85 }), { t0 }))
    c.reset()
    expect(c.counts).toEqual({ valid: 0, rejected: 0, total: 0 })
    expect(c.phase).toBe('waiting')
    expect(c.lastRep).toBeNull()
  })

  it('il totale è sempre valide + scartate', () => {
    const c = newCounter()
    let t0 = ready(c)
    for (const bottom of [85, 120, 90, 125, 80]) {
      const angles = repAngles({ top: 172, bottom })
      feed(c, toSamples(angles, { t0 }))
      t0 += angles.length * FRAME_MS
    }
    expect(c.counts).toEqual({ valid: 3, rejected: 2, total: 5 })
  })
})

describe('config.ts — soglie di default', () => {
  it('sono coerenti tra loro: depthMax < attemptBelow < downStart < upMin', () => {
    const { elbow } = PUSHUP_CONFIG
    expect(elbow.depthMax).toBeLessThan(elbow.attemptBelow)
    expect(elbow.attemptBelow).toBeLessThan(elbow.downStart)
    expect(elbow.downStart).toBeLessThan(elbow.upMin)
    expect(elbow.upMin).toBeLessThanOrEqual(180)
  })
})
