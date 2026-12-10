import { describe, expect, it } from 'vitest'
import { DEFAULT_MANUAL_RULES, loadTrackMode, manualPoints, parseManualRules, previewManualPoints, saveTrackMode } from './manual.ts'

describe('punti a mano', () => {
  it('la metà, arrotondata per difetto (come il database)', () => {
    expect(manualPoints(21, 50)).toBe(10)
    expect(manualPoints(20, 50)).toBe(10)
    expect(manualPoints(1, 50)).toBe(0)
    expect(manualPoints(100, 25)).toBe(25)
    expect(manualPoints(-5, 50)).toBe(0)
  })

  it('anteprima con il tetto giornaliero', () => {
    expect(previewManualPoints(100, DEFAULT_MANUAL_RULES)).toEqual({ points: 50, capped: false })
    expect(previewManualPoints(100, DEFAULT_MANUAL_RULES, 50)).toEqual({ points: 10, capped: true })
    expect(previewManualPoints(100, DEFAULT_MANUAL_RULES, 60)).toEqual({ points: 0, capped: true })
    expect(previewManualPoints(100, DEFAULT_MANUAL_RULES, 999)).toEqual({ points: 0, capped: true })
  })

  it('legge le impostazioni, con valori di partenza se mancano o sono strane', () => {
    expect(parseManualRules([{ key: 'manual_points_percent', value: '30' }, { key: 'manual_daily_points_cap', value: '100' }])).toEqual({ percent: 30, dailyCap: 100 })
    expect(parseManualRules([])).toEqual(DEFAULT_MANUAL_RULES)
    expect(parseManualRules([{ key: 'manual_points_percent', value: 'boh' }, { key: 'manual_daily_points_cap', value: '-4' }])).toEqual(DEFAULT_MANUAL_RULES)
  })
})

describe('modo di allenamento ricordato', () => {
  it('di partenza con la telecamera; si ricorda la scelta', () => {
    const m = new Map<string, string>()
    const store = { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) }
    expect(loadTrackMode(store)).toBe('camera')
    saveTrackMode('manual', store)
    expect(loadTrackMode(store)).toBe('manual')
    saveTrackMode('camera', store)
    expect(loadTrackMode(store)).toBe('camera')
    saveTrackMode('guided', store)
    expect(loadTrackMode(store)).toBe('guided')
    expect(loadTrackMode(null)).toBe('camera')
  })
})
