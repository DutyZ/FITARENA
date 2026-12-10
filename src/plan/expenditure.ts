// Quante calorie consumi davvero? Si ricava dalle pesate e da quello che mangi:
//   consumo = calorie mangiate al giorno − (kg presi o persi × 7700 ÷ giorni)
// È una stima: più giorni registri (pesate E pasti), più è affidabile. Funzioni pure e testate.
import { KCAL_PER_KG } from './body.ts'

export interface WeightDay {
  day: string // "2026-12-10"
  weight_kg: number
}

export interface IntakeDay {
  day: string
  total_kcal: number
}

export interface Expenditure {
  /** Calorie consumate al giorno, in media. */
  kcalPerDay: number
  /** Variazione del peso nel periodo (positivo = sei salito). */
  deltaKg: number
  /** Giorni tra la prima e l'ultima pesata usate. */
  spanDays: number
  /** Giorni del periodo in cui hai registrato i pasti. */
  loggedDays: number
  /** Calorie mangiate al giorno in media (nei giorni registrati). */
  avgIntake: number
  /** 'low' = pochi dati: prendila come un'idea, non come un numero. */
  confidence: 'low' | 'good'
}

/** Pesate nell'ultimo periodo per fare la stima. */
export const WINDOW_DAYS = 21
const MIN_SPAN_DAYS = 6
const MIN_LOGGED_DAYS = 4

const dayNumber = (day: string) => Math.round(Date.UTC(Number(day.slice(0, 4)), Number(day.slice(5, 7)) - 1, Number(day.slice(8, 10))) / 86_400_000)
const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length

/**
 * Stima del consumo. Il peso di inizio e di fine sono le medie delle prime/ultime due pesate (si riduce il
 * "rumore" di un giorno: acqua, sale, ciclo...). null se i dati non bastano.
 */
export function estimateExpenditure(weights: readonly WeightDay[], intake: readonly IntakeDay[], today: string): Expenditure | null {
  const t = dayNumber(today)
  const ws = weights
    .map((w) => ({ n: dayNumber(w.day), kg: w.weight_kg }))
    .filter((w) => w.n <= t && w.n > t - WINDOW_DAYS)
    .sort((a, b) => a.n - b.n)
  if (ws.length < 3) return null

  const head = ws.slice(0, Math.min(2, ws.length - 1))
  const tail = ws.slice(-Math.min(2, ws.length - 1))
  const headDay = mean(head.map((w) => w.n))
  const tailDay = mean(tail.map((w) => w.n))
  const spanDays = tailDay - headDay
  if (spanDays < MIN_SPAN_DAYS) return null
  const deltaKg = mean(tail.map((w) => w.kg)) - mean(head.map((w) => w.kg))

  // calorie mangiate: solo i giorni in cui hai registrato (almeno 800 kcal: sotto, di solito hai registrato a metà)
  const first = ws[0].n
  const last = ws[ws.length - 1].n
  const logged = intake.filter((d) => {
    const n = dayNumber(d.day)
    return n >= first && n <= last && n < t && d.total_kcal >= 800
  })
  if (logged.length < MIN_LOGGED_DAYS) return null
  const avgIntake = mean(logged.map((d) => d.total_kcal))

  const kcalPerDay = avgIntake - (deltaKg * KCAL_PER_KG) / spanDays
  if (!Number.isFinite(kcalPerDay) || kcalPerDay < 1000 || kcalPerDay > 5500) return null

  const share = logged.length / Math.max(1, last - first)
  return {
    kcalPerDay: Math.round(kcalPerDay),
    deltaKg: Math.round(deltaKg * 100) / 100,
    spanDays: Math.round(spanDays),
    loggedDays: logged.length,
    avgIntake: Math.round(avgIntake),
    confidence: share >= 0.6 && spanDays >= 10 ? 'good' : 'low',
  }
}

export interface Verdict {
  level: 'great' | 'ok' | 'off' | 'unknown'
  text: string
}

/** Com'è andata rispetto all'obiettivo: la variazione di peso a settimana contro quella prevista dal piano. */
export function judgeProgress(e: Expenditure, direction: 'lose' | 'gain' | 'maintain', plannedKgPerWeek: number): Verdict {
  const perWeek = (e.deltaKg / e.spanDays) * 7
  const abs = Math.abs(perWeek)
  const fmt = (n: number) => `${n > 0 ? '+' : n < 0 ? '−' : ''}${Math.abs(n).toFixed(2).replace('.', ',')} kg a settimana`
  if (direction === 'maintain') {
    return abs <= 0.2 ? { level: 'great', text: `Peso stabile (${fmt(perWeek)}): perfetto.` } : { level: 'off', text: `Il peso si muove (${fmt(perWeek)}) più del previsto.` }
  }
  const towards = direction === 'lose' ? -perWeek : perWeek
  if (towards <= 0.02) return { level: 'off', text: `Per ora non ti stai muovendo verso l'obiettivo (${fmt(perWeek)}).` }
  if (towards >= plannedKgPerWeek * 0.7 && towards <= plannedKgPerWeek * 1.6) return { level: 'great', text: `Sei sul ritmo giusto (${fmt(perWeek)}).` }
  if (towards < plannedKgPerWeek * 0.7) return { level: 'ok', text: `Vai nella direzione giusta ma piano (${fmt(perWeek)}).` }
  return { level: 'ok', text: `Vai più veloce del previsto (${fmt(perWeek)}): attenzione a non esagerare.` }
}
