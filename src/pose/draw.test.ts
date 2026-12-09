import { describe, expect, it } from 'vitest'
import type { NormalizedLandmark } from '@mediapipe/tasks-vision'
import { pickDrawSide, SkeletonPainter } from './draw.ts'
import { SKELETONS } from './skeletons.ts'

function lms(vis: Partial<Record<number, number>>): NormalizedLandmark[] {
  return Array.from({ length: 33 }, (_, i) => ({ x: 0.1 + i * 0.01, y: 0.5, z: 0, visibility: vis[i] ?? 0 }))
}

/** Tutti i punti di un lato visibili con la stessa affidabilità. */
function sideVisible(side: 'left' | 'right', v: number): Partial<Record<number, number>> {
  const idx = side === 'left' ? [11, 13, 15, 23, 25, 27] : [12, 14, 16, 24, 26, 28]
  return Object.fromEntries(idx.map((i) => [i, v]))
}

function fakeCtx() {
  const calls = { arc: 0, lineTo: 0, moveTo: 0 }
  const ctx = {
    canvas: { width: 100, height: 100 },
    clearRect: () => {},
    beginPath: () => {},
    stroke: () => {},
    fill: () => {},
    moveTo: () => void calls.moveTo++,
    lineTo: () => void calls.lineTo++,
    arc: () => void calls.arc++,
  } as unknown as CanvasRenderingContext2D
  return { ctx, calls }
}

const colors = { line: '#fff', point: '#fff' }

describe('pickDrawSide', () => {
  it('sceglie il lato più visibile', () => {
    const l = lms({ ...sideVisible('left', 0.9), ...sideVisible('right', 0.3) })
    expect(pickDrawSide(l, SKELETONS.pushup, null)).toBe('left')
  })

  it('non cambia lato per una piccola differenza', () => {
    const l = lms({ ...sideVisible('left', 0.7), ...sideVisible('right', 0.8) })
    expect(pickDrawSide(l, SKELETONS.pushup, 'left')).toBe('left')
  })

  it('cambia lato quando l’altro è nettamente migliore', () => {
    const l = lms({ ...sideVisible('left', 0.3), ...sideVisible('right', 0.9) })
    expect(pickDrawSide(l, SKELETONS.pushup, 'left')).toBe('right')
  })
})

describe('SkeletonPainter', () => {
  it('piegamenti: solo 2 pallini (gomito, anca) su un solo lato', () => {
    const { ctx, calls } = fakeCtx()
    new SkeletonPainter(SKELETONS.pushup).draw(ctx, lms({ ...sideVisible('left', 0.9), ...sideVisible('right', 0.2) }), colors)
    expect(calls.arc).toBe(2)
  })

  it('squat: un pallino per ginocchio, due in tutto', () => {
    const { ctx, calls } = fakeCtx()
    new SkeletonPainter(SKELETONS.squat).draw(ctx, lms({ ...sideVisible('left', 0.9), ...sideVisible('right', 0.9) }), colors)
    expect(calls.arc).toBe(2)
  })

  it('non disegna i punti poco visibili', () => {
    const { ctx, calls } = fakeCtx()
    new SkeletonPainter(SKELETONS.plank).draw(ctx, lms({ 11: 0.1, 23: 0.1, 27: 0.1 }), colors)
    expect(calls.arc).toBe(0)
    expect(calls.lineTo).toBe(0)
  })

  it('senza persona il canvas resta vuoto', () => {
    const { ctx, calls } = fakeCtx()
    new SkeletonPainter(SKELETONS.plank).draw(ctx, null, colors)
    expect(calls.arc + calls.lineTo + calls.moveTo).toBe(0)
  })
})
