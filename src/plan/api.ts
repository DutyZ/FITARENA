// Chiamate al database e all'analisi dei piatti per la parte "Piano" (corpo, peso, pasti).
import { FunctionsHttpError } from '@supabase/supabase-js'
import type { MealEstimate } from '../../supabase/functions/_shared/meal.ts'
import { GameApiError, rpc } from '../game/api.ts'
import { requireClient } from '../lib/supabase.ts'
import type { PreparedImage } from '../meal/image.ts'
import { computeNutrition, type BodyProfile } from './body.ts'

export type { MealEstimate }

// ───────────── Corpo e obiettivo ─────────────

interface BodyRow {
  sex: BodyProfile['sex']
  age: number
  height_cm: number
  weight_kg: number
  target_weight_kg: number
  activity: BodyProfile['activity']
  level: BodyProfile['level']
  workout_days: number
  exercises_per_session: number
  daily_kcal_target: number | null
  meals_per_day?: number
  pace: BodyProfile['pace']
  cheat_meals_per_week: number
  cheat_extra_kcal: number
  plan_started_at: string
}

export interface SavedBody {
  profile: BodyProfile
  /** Quando è partita la scheda (serve a sapere a che settimana siamo). */
  planStartedAt: Date
  /** Le calorie del piano salvate sul server (servono ai punti "calorie giuste"). */
  dailyKcalTarget: number | null
  /** Pasti al giorno salvati sul server (1-4). */
  mealsPerDay: number
}

function fromRow(r: BodyRow): SavedBody {
  return {
    profile: {
      sex: r.sex,
      age: r.age,
      heightCm: Number(r.height_cm),
      weightKg: Number(r.weight_kg),
      targetWeightKg: Number(r.target_weight_kg),
      activity: r.activity,
      level: r.level,
      workoutDays: r.workout_days,
      exercisesPerSession: r.exercises_per_session ?? 4,
      pace: r.pace,
      cheatMealsPerWeek: r.cheat_meals_per_week,
      cheatExtraKcal: r.cheat_extra_kcal,
    },
    planStartedAt: new Date(`${r.plan_started_at}T00:00:00`),
    dailyKcalTarget: r.daily_kcal_target ?? null,
    mealsPerDay: r.meals_per_day ?? 4,
  }
}

/** Il mio profilo; `body: null` se non l'ho ancora compilato (così Loadable non lo scambia per "sto caricando"). */
export async function fetchBody(): Promise<{ body: SavedBody | null }> {
  const row = await rpc<BodyRow | null>('get_body_profile')
  return { body: row ? fromRow(row) : null }
}

export async function saveBody(p: BodyProfile): Promise<SavedBody> {
  const row = await rpc<BodyRow>('save_body_profile', {
    p_sex: p.sex,
    p_age: p.age,
    p_height_cm: p.heightCm,
    p_weight_kg: p.weightKg,
    p_target_kg: p.targetWeightKg,
    p_activity: p.activity,
    p_level: p.level,
    p_workout_days: p.workoutDays,
    p_pace: p.pace,
    p_cheat_meals: p.cheatMealsPerWeek,
    p_cheat_extra_kcal: p.cheatExtraKcal,
    p_exercises_per_session: p.exercisesPerSession,
    p_daily_kcal: computeNutrition(p).dailyKcal,
  })
  return fromRow(row)
}

/** Registra la pesata di oggi. Il server assegna i punti (pesata e, ogni 7 giorni di fila, il bonus). */
export const logWeight = (kg: number) =>
  rpc<{ weighin_points: number; streak_bonus: number; streak: number }>('log_weight', { p_weight_kg: kg })

/** Aggiorna le calorie del piano sul server (dopo una nuova pesata cambiano). */
/** Quanti pasti al giorno fa (1-4): la dieta e i punti "calorie giuste" si adattano. */
export const setMealsPerDay = (n: number) => rpc<null>('set_meals_per_day', { p_meals: n })

export const setDailyKcalTarget = (kcal: number) => rpc<null>('set_daily_kcal_target', { p_daily_kcal: kcal })

export interface WeightPoint {
  day: string
  weight_kg: number
}

export async function fetchWeightHistory(days = 180): Promise<WeightPoint[]> {
  const rows = await rpc<{ day: string; weight_kg: number | string }[]>('weight_history', { p_days: days })
  return rows.map((r) => ({ day: r.day, weight_kg: Number(r.weight_kg) }))
}

// ───────────── Pasti ─────────────

export interface Meal {
  id: string
  name: string
  kcal: number
  grams: number | null
  protein_g: number | null
  carbs_g: number | null
  fat_g: number | null
  source: 'photo' | 'text' | 'manual'
  items: { name: string; grams: number; kcal: number }[]
  created_at: string
}

export interface MealsDay {
  day: string
  total_kcal: number
  meals: Meal[]
}

export const fetchMeals = (day?: string) => rpc<MealsDay>('list_meals', { p_day: day ?? null })

export const addMeal = (m: { name: string; kcal: number; grams?: number | null; protein_g?: number | null; carbs_g?: number | null; fat_g?: number | null; source: 'photo' | 'text' | 'manual'; items?: Meal['items'] }) =>
  rpc<{ id: string; day: string }>('add_meal', {
    p_name: m.name,
    p_kcal: m.kcal,
    p_grams: m.grams ?? null,
    p_protein: m.protein_g ?? null,
    p_carbs: m.carbs_g ?? null,
    p_fat: m.fat_g ?? null,
    p_source: m.source,
    p_items: m.items ?? [],
  })

export const deleteMeal = (id: string) => rpc<null>('delete_meal', { p_id: id })

/** Un pasto "da rimettere": gli ultimi mangiati o i preferiti. */
export interface QuickMeal {
  id?: string
  name: string
  kcal: number
  grams: number | null
  protein_g: number | null
  carbs_g: number | null
  fat_g: number | null
}

export const fetchRecentMeals = (limit = 8) => rpc<QuickMeal[]>('recent_meals', { p_limit: limit })
export const fetchFavoriteMeals = () => rpc<QuickMeal[]>('list_favorite_meals')
export const deleteFavoriteMeal = (id: string) => rpc<null>('delete_favorite_meal', { p_id: id })

export const saveFavoriteMeal = (m: QuickMeal) =>
  rpc<null>('save_favorite_meal', { p_name: m.name, p_kcal: m.kcal, p_grams: m.grams, p_protein: m.protein_g, p_carbs: m.carbs_g, p_fat: m.fat_g })

export interface DayTotal {
  day: string
  total_kcal: number
}

export const fetchMealsWeek = (days = 7) => rpc<DayTotal[]>('meals_week', { p_days: days })

// ───────────── Analisi della foto ─────────────

/** Il codice dell'errore dentro la risposta della funzione (es. "ai_rate_limited"). */
async function functionErrorCode(error: unknown): Promise<string> {
  if (error instanceof FunctionsHttpError) {
    try {
      const body = (await error.context.json()) as { error?: string }
      if (typeof body.error === 'string') return body.error
    } catch {
      // la funzione non c'è (404) o non ha risposto in JSON: vuol dire che non è stata pubblicata
    }
    return 'ai_not_configured'
  }
  return 'network'
}

/** Cosa si vuole far stimare: la foto di un piatto, una descrizione scritta ("un panino con salame e mozzarella"), o tutte e due. */
export interface MealInput {
  image?: PreparedImage
  description?: string
}

/**
 * Manda la foto e/o la descrizione alla funzione di Supabase che la fa stimare a Gemini (Google).
 * Con `correction` rifà la stima tenendo conto di quello che ha detto l'utente ("è risotto al formaggio").
 */
export async function analyzeMeal(input: MealInput, correction?: string, previous?: MealEstimate): Promise<MealEstimate> {
  const { data, error } = await requireClient().functions.invoke<{ meal: MealEstimate }>('analyze-meal', {
    body: {
      ...(input.image ? { image: input.image.base64, mediaType: input.image.mediaType } : {}),
      ...(input.description ? { description: input.description } : {}),
      correction,
      previous,
    },
  })
  if (error) throw new GameApiError(await functionErrorCode(error), error)
  if (!data?.meal) throw new GameApiError('ai_failed')
  return data.meal
}
