import { describe, expect, it } from 'vitest'
import { estimateExpenditure, judgeProgress, type Expenditure, type IntakeDay, type WeightDay } from './expenditure.ts'

const TODAY = '2026-12-20'
const dayAgo = (n: number) => {
  const d = new Date(Date.UTC(2026, 11, 20 - n))
  return d.toISOString().slice(0, 10)
}

/** Peso che scende di `perDay` kg al giorno partendo da `start`, una pesata al giorno per `days` giorni. */
const weights = (start: number, perDay: number, days: number): WeightDay[] =>
  Array.from({ length: days }, (_, i) => ({ day: dayAgo(days - i), weight_kg: start + perDay * i }))
const intake = (kcal: number, days: number): IntakeDay[] => Array.from({ length: days }, (_, i) => ({ day: dayAgo(days - i), total_kcal: kcal }))

describe('estimateExpenditure', () => {
  it('peso stabile: consumo = quello che mangi', () => {
    const e = estimateExpenditure(weights(80, 0, 14), intake(2400, 14), TODAY)!
    expect(e.kcalPerDay).toBe(2400)
    expect(e.deltaKg).toBe(0)
  })

  it('peso in calo: consumi più di quello che mangi (0,1 kg/giorno ≈ +770 kcal)', () => {
    const e = estimateExpenditure(weights(90, -0.1, 14), intake(1800, 14), TODAY)!
    expect(e.kcalPerDay).toBeGreaterThan(2400)
    expect(e.kcalPerDay).toBeLessThan(2700)
    expect(e.deltaKg).toBeLessThan(0)
  })

  it('peso in salita: consumi meno di quello che mangi', () => {
    const e = estimateExpenditure(weights(70, 0.05, 14), intake(3000, 14), TODAY)!
    expect(e.kcalPerDay).toBeLessThan(3000)
  })

  it('il rumore di un giorno (acqua) non sposta troppo la stima', () => {
    const w = weights(80, 0, 14)
    w[13] = { ...w[13], weight_kg: 81.2 } // un giorno di ritenzione idrica
    const e = estimateExpenditure(w, intake(2400, 14), TODAY)!
    expect(Math.abs(e.kcalPerDay - 2400)).toBeLessThan(700)
  })

  it('pochi dati = nessuna stima', () => {
    expect(estimateExpenditure(weights(80, 0, 2), intake(2400, 14), TODAY)).toBeNull() // 2 pesate
    expect(estimateExpenditure(weights(80, 0, 5), intake(2400, 5), TODAY)).toBeNull() // troppo vicine nel tempo
    expect(estimateExpenditure(weights(80, 0, 14), intake(2400, 2), TODAY)).toBeNull() // pochi pasti registrati
    expect(estimateExpenditure([], [], TODAY)).toBeNull()
  })

  it('giorni con pochissime calorie (registrati a metà) non contano', () => {
    const half = intake(2400, 14).map((d, i) => (i < 8 ? { ...d, total_kcal: 300 } : d))
    expect(estimateExpenditure(weights(80, 0, 14), half, TODAY)?.kcalPerDay).toBe(2400) // restano solo i 6 giorni buoni
    const almostAll = intake(2400, 14).map((d, i) => (i < 11 ? { ...d, total_kcal: 300 } : d))
    expect(estimateExpenditure(weights(80, 0, 14), almostAll, TODAY)).toBeNull() // ne restano 3: pochi
  })

  it('risultati assurdi vengono scartati', () => {
    expect(estimateExpenditure(weights(80, -0.7, 14), intake(1500, 14), TODAY)).toBeNull() // -9 kg in due settimane
  })

  it('la fiducia cresce con i dati', () => {
    expect(estimateExpenditure(weights(80, 0, 14), intake(2400, 14), TODAY)!.confidence).toBe('good')
    const few = estimateExpenditure(weights(80, 0, 14), intake(2400, 14).filter((_, i) => i % 2 === 0), TODAY)
    expect(few?.confidence).toBe('low')
  })

  it('ignora pesate vecchie (oltre 21 giorni) e future', () => {
    const old = weights(95, 0, 40) // 40 giorni di dati: contano solo gli ultimi 21
    const e = estimateExpenditure(old, intake(2200, 40), TODAY)!
    expect(e.spanDays).toBeLessThanOrEqual(20)
  })
})

describe('judgeProgress', () => {
  const e = (deltaKg: number, spanDays = 14): Expenditure => ({ kcalPerDay: 2400, deltaKg, spanDays, loggedDays: 14, avgIntake: 2000, confidence: 'good' })

  it('dimagrire: sul ritmo, piano, troppo veloce, fermo', () => {
    expect(judgeProgress(e(-1), 'lose', 0.5).level).toBe('great') // -0,5 kg/sett
    expect(judgeProgress(e(-0.4), 'lose', 0.5).level).toBe('ok') // piano
    expect(judgeProgress(e(-2.4), 'lose', 0.5).text).toMatch(/più veloce/)
    expect(judgeProgress(e(0.3), 'lose', 0.5).level).toBe('off')
  })

  it('mettere massa: sale = bene', () => {
    expect(judgeProgress(e(0.5), 'gain', 0.25).level).toBe('great')
    expect(judgeProgress(e(-0.5), 'gain', 0.25).level).toBe('off')
  })

  it('mantenimento: stabile = bene', () => {
    expect(judgeProgress(e(0.1), 'maintain', 0).level).toBe('great')
    expect(judgeProgress(e(1.5), 'maintain', 0).level).toBe('off')
  })
})
