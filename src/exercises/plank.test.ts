import { describe, expect, it } from 'vitest'
import { PLANK_CONFIG } from './config.ts'
import { HoldTimer, type HoldStatus } from './HoldTimer.ts'
import { PlankDetector, type HoldState } from './plank.ts'
import { FRAME_MS, makePose, plankFrames, seg, TEST_PLANK_CONFIG, type Segment } from './simulate.ts'

// ───────────── HoldTimer: numeri puri, tempi esatti ─────────────

function runTimer(segments: Segment[], cfg = TEST_PLANK_CONFIG): HoldStatus {
  const timer = new HoldTimer(cfg)
  let status = timer.status
  for (const f of plankFrames(segments)) status = timer.update({ t: f.t, deviation: f.dev, inPosition: f.inPosition })
  return status
}

describe('HoldTimer — il cronometro', () => {
  it('conta i secondi con il corpo in linea (10 s → circa 10 s)', () => {
    const s = runTimer([seg(10_000)])
    expect(s.phase).toBe('holding')
    expect(s.seconds).toBeCloseTo(10, 0)
    expect(s.faults).toBe(0)
  })

  it('non parte prima del tempo di attesa (0,5 s: ancora "arming", 0 secondi)', () => {
    const s = runTimer([seg(500)])
    expect(s.phase).toBe('arming')
    expect(s.seconds).toBe(0)
  })

  it('l’attesa iniziale viene accreditata una volta partito', () => {
    expect(runTimer([seg(1_200)]).seconds).toBeCloseTo(1.2, 0)
  })

  it('bacino che cala per troppo tempo: il cronometro si ferma', () => {
    const s = runTimer([seg(5_000), seg(3_000, 30)])
    expect(s.phase).toBe('paused')
    expect(s.fault).toBe('back-arched')
    expect(s.faults).toBe(1)
    // 5 s buoni + la tolleranza di 0,6 s prima di fermarsi, non i 3 s del cedimento
    expect(s.seconds).toBeGreaterThan(5)
    expect(s.seconds).toBeLessThan(6)
    expect(s.lostSeconds).toBeGreaterThan(2)
  })

  it('bacino troppo alto: si ferma e segnala "hips-high"', () => {
    const s = runTimer([seg(5_000), seg(2_000, -30)])
    expect(s.phase).toBe('paused')
    expect(s.fault).toBe('hips-high')
    expect(s.lastFault).toBe('hips-high')
  })

  it('un errore breve (0,3 s) è tollerato: nessuna pausa, nessun cedimento', () => {
    const s = runTimer([seg(5_000), seg(300, 30), seg(5_000)])
    expect(s.faults).toBe(0)
    expect(s.phase).toBe('holding')
    expect(s.seconds).toBeCloseTo(10.3, 0)
  })

  it('quando si rimette in linea il cronometro riparte da dove era', () => {
    const s = runTimer([seg(5_000), seg(3_000, 30), seg(5_000)])
    expect(s.phase).toBe('holding')
    expect(s.faults).toBe(1)
    expect(s.lastFault).toBe('back-arched')
    // 5 + 0,6 (tolleranza) + 5 = circa 10,6; i secondi persi non si contano
    expect(s.seconds).toBeGreaterThan(10)
    expect(s.seconds).toBeLessThan(11)
    expect(s.seconds + s.lostSeconds).toBeLessThan(13.7)
  })

  it('con penalità, ogni cedimento toglie secondi', () => {
    const cfg = { ...TEST_PLANK_CONFIG, timer: { ...TEST_PLANK_CONFIG.timer, penaltySec: 2 } }
    const plain = runTimer([seg(5_000), seg(3_000, 30), seg(5_000)])
    const penalised = runTimer([seg(5_000), seg(3_000, 30), seg(5_000)], cfg)
    expect(penalised.seconds).toBeCloseTo(plain.seconds - 2, 1)
  })

  it('la penalità non porta mai sotto zero', () => {
    const cfg = { ...TEST_PLANK_CONFIG, timer: { ...TEST_PLANK_CONFIG.timer, penaltySec: 50 } }
    expect(runTimer([seg(2_000), seg(2_000, 30)], cfg).seconds).toBe(0)
  })

  it('due cedimenti = due penalità', () => {
    const cfg = { ...TEST_PLANK_CONFIG, timer: { ...TEST_PLANK_CONFIG.timer, penaltySec: 1 } }
    const s = runTimer([seg(4_000), seg(2_000, 30), seg(4_000), seg(2_000, -35), seg(4_000)], cfg)
    expect(s.faults).toBe(2)
  })

  it('i limiti sono inclusi: 15° di cedimento e 20° di bacino alto vanno bene', () => {
    expect(runTimer([seg(4_000, 15)]).faults).toBe(0)
    expect(runTimer([seg(4_000, -20)]).faults).toBe(0)
    // appena oltre il limite, fin dall'inizio: il cronometro non parte mai
    expect(runTimer([seg(5_000, 15.5)])).toMatchObject({ phase: 'waiting', seconds: 0 })
    expect(runTimer([seg(5_000, -21)])).toMatchObject({ phase: 'waiting', seconds: 0 })
  })

  it('se non si è in linea fin dall’inizio il cronometro non parte', () => {
    const s = runTimer([seg(5_000, 30)])
    expect(s.seconds).toBe(0)
    expect(s.phase).toBe('waiting')
  })

  it('fuori posizione (es. in piedi) non conta nulla', () => {
    const s = runTimer([seg(8_000, 0, false)])
    expect(s.seconds).toBe(0)
    expect(s.phase).toBe('waiting')
  })

  it('uscire dalla posizione ferma il cronometro e tiene il totale; rientrando riparte', () => {
    const left = runTimer([seg(5_000), seg(2_000, 0, false)])
    expect(left.phase).toBe('waiting')
    expect(left.seconds).toBeCloseTo(5, 0)
    const back = runTimer([seg(5_000), seg(2_000, 0, false), seg(4_000)])
    expect(back.phase).toBe('holding')
    // 5 s + 4 s di nuovo in linea (l'attesa di 1 s viene accreditata)
    expect(back.seconds).toBeCloseTo(9, 0)
  })

  it('un buco di dati enorme non regala secondi', () => {
    const timer = new HoldTimer(TEST_PLANK_CONFIG)
    for (const f of plankFrames([seg(3_000)])) timer.update({ t: f.t, deviation: 0, inPosition: true })
    const before = timer.status.seconds
    timer.update({ t: 3_000 + 60_000, deviation: 0, inPosition: true }) // 1 minuto dopo
    expect(timer.status.seconds - before).toBeLessThanOrEqual(0.25 + 1e-9)
  })

  it('reset azzera tutto', () => {
    const timer = new HoldTimer(TEST_PLANK_CONFIG)
    for (const f of plankFrames([seg(5_000), seg(3_000, 30)])) timer.update({ t: f.t, deviation: f.dev, inPosition: true })
    timer.reset()
    expect(timer.status).toEqual({ phase: 'waiting', seconds: 0, lostSeconds: 0, faults: 0, fault: null, lastFault: null })
  })
})

// ───────────── PlankDetector: dai landmark al cronometro ─────────────

function runDetector(
  detector: PlankDetector,
  segments: Segment[],
  opts: { pose?: Parameters<typeof makePose>[2]; noise?: number[]; t0?: number } = {},
): HoldState {
  let state = detector.state
  plankFrames(segments, opts.t0 ?? 0).forEach((f, i) => {
    const n = opts.noise ? opts.noise[i % opts.noise.length] : 0
    // plank sugli avambracci: gomito a 90°
    state = detector.update(makePose(90, f.dev + n, { ...opts.pose, t: f.t }))
  })
  return state
}

describe('PlankDetector', () => {
  it('con il corpo in linea misura 0° e il cronometro corre', () => {
    const s = runDetector(new PlankDetector(TEST_PLANK_CONFIG), [seg(6_000)])
    expect(s.kind).toBe('hold')
    expect(s.phase).toBe('holding')
    expect(s.seconds).toBeCloseTo(6, 0)
    expect(s.live?.deviation).toBeCloseTo(0, 0)
    expect(s.live?.inPosition).toBe(true)
  })

  it('bacino che cala: misura l’angolo e ferma il cronometro', () => {
    const s = runDetector(new PlankDetector(TEST_PLANK_CONFIG), [seg(4_000), seg(3_000, 30)])
    expect(s.live?.deviation).toBeCloseTo(30, 0)
    expect(s.phase).toBe('paused')
    expect(s.fault).toBe('back-arched')
    expect(s.seconds).toBeLessThan(5.2)
  })

  it('bacino troppo alto: ferma il cronometro', () => {
    const s = runDetector(new PlankDetector(TEST_PLANK_CONFIG), [seg(4_000), seg(3_000, -35)])
    expect(s.fault).toBe('hips-high')
    expect(s.phase).toBe('paused')
  })

  it('funziona da entrambi i lati e con la persona rivolta dall’altra parte', () => {
    for (const pose of [{ facing: -1 as const }, { side: 'left' as const }, { side: 'left' as const, facing: -1 as const }]) {
      const s = runDetector(new PlankDetector(TEST_PLANK_CONFIG), [seg(5_000)], { pose })
      expect(s.seconds, JSON.stringify(pose)).toBeCloseTo(5, 0)
    }
  })

  it('con il tremolio dei landmark (±3°) non si ferma e non cede', () => {
    const noise = [3, -2, 3, -3, 2, -3, 3, -1, 2, -3]
    const s = runDetector(new PlankDetector(TEST_PLANK_CONFIG), [seg(10_000)], { noise })
    expect(s.faults).toBe(0)
    expect(s.seconds).toBeCloseTo(10, 0)
  })

  it('una persona in piedi non fa partire nulla', () => {
    const d = new PlankDetector(TEST_PLANK_CONFIG)
    let state = d.state
    for (let i = 0; i < 150; i++) {
      state = d.update({ ...makePose(90, 0, { t: i * FRAME_MS }), worldLandmarks: standingWorld(), landmarks: standingImage(), timestamp: i * FRAME_MS })
    }
    expect(state.live?.inPosition).toBe(false)
    expect(state.seconds).toBe(0)
  })

  it('persona che sparisce per più di mezzo secondo: il cronometro si ferma e tiene il totale', () => {
    const d = new PlankDetector(TEST_PLANK_CONFIG)
    runDetector(d, [seg(5_000)])
    let t = 5_000
    for (let i = 0; i < 40; i++, t += FRAME_MS) d.update({ landmarks: null, worldLandmarks: null, timestamp: t })
    expect(d.state.phase).toBe('waiting')
    expect(d.state.seconds).toBeCloseTo(5, 0)
  })

  it('punti poco visibili = non si vede', () => {
    const d = new PlankDetector(TEST_PLANK_CONFIG)
    expect(d.update(makePose(90, 0, { visibility: 0.2 })).live).toBeNull()
  })

  it('reset riparte da zero', () => {
    const d = new PlankDetector(TEST_PLANK_CONFIG)
    runDetector(d, [seg(5_000)])
    d.reset()
    expect(d.state).toMatchObject({ phase: 'waiting', seconds: 0, faults: 0, live: null })
  })
})

describe('PLANK_CONFIG — soglie di default', () => {
  it('sono sensate', () => {
    expect(PLANK_CONFIG.body.maxSagDeg).toBeGreaterThan(0)
    expect(PLANK_CONFIG.body.maxPikeDeg).toBeGreaterThan(0)
    expect(PLANK_CONFIG.timer.graceMs).toBeGreaterThanOrEqual(0)
    expect(PLANK_CONFIG.timer.penaltySec).toBeGreaterThanOrEqual(0)
    expect(PLANK_CONFIG.timer.maxFrameGapMs).toBeGreaterThan(FRAME_MS)
  })
})

// persona in piedi, di profilo: busto e gambe verticali (nessuna posizione di plank)
function standingWorld() {
  return standing(0)
}
function standingImage() {
  return standing(0.5)
}
function standing(offset: number) {
  const pts = Array.from({ length: 33 }, () => ({ x: 0, y: 0, z: 0, visibility: 0 }))
  const set = (i: number, x: number, y: number) => (pts[i] = { x: offset + x * 0.3, y: offset + y * 0.3, z: 0, visibility: 0.95 })
  for (const [sh, hp, an] of [[11, 23, 27], [12, 24, 28]]) {
    set(sh, 0.02, 0)
    set(hp, 0, 0.55)
    set(an, 0.03, 1.5)
  }
  return pts
}
