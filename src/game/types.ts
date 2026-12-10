import type { ExerciseId } from '../exercises/index.ts'

export type { ExerciseId }

/** Periodi delle classifiche: settimana in corso, mese in corso, da sempre. */
export type Period = 'week' | 'month' | 'all'
/** Periodi dei recap (settimana o mese). */
export type RecapPeriod = 'week' | 'month'

export interface ExerciseRule {
  exercise: ExerciseId
  label: string
  kind: 'reps' | 'hold'
  points_per_valid_rep: number
  seconds_per_point: number | null
}

export interface LevelInfo {
  level: number | null
  name: string | null
  min_points: number | null
  next_level: number | null
  next_name: string | null
  next_min_points: number | null
}

export interface BadgeInfo {
  code: string
  name: string
  description: string
  icon: string
}

export interface SubmitResult {
  workout_id: string
  points: number
  total_points: number
  level: LevelInfo
  leveled_up: boolean
  new_badges: BadgeInfo[]
  streak: { current: number; longest: number }
  /** true se il database aveva già questo salvataggio (l'app aveva riprovato): non è stato contato di nuovo. */
  duplicate?: boolean
  /** Registrato senza telecamera: punti ridotti. */
  manual?: boolean
  /** Il tetto giornaliero degli allenamenti a mano ha tolto dei punti. */
  capped?: boolean
}

export interface ChallengeMember {
  user_id: string
  username: string
  display_name: string
  status: 'invited' | 'accepted'
  score: number
}

export interface Challenge {
  id: string
  /** null = tutti gli esercizi (si contano i punti) */
  exercise: string | null
  label: string
  metric: 'valid_reps' | 'seconds' | 'points'
  starts_at: string
  ends_at: string
  finished: boolean
  creator: string
  is_creator: boolean
  my_status: 'invited' | 'accepted'
  /** Già in ordine di punteggio. */
  members: ChallengeMember[]
}

/** Una riga della classifica "Costanza" (pesate, dieta, serie): mai pesi né calorie degli amici. */
export interface WellnessRow {
  rank: number
  user_id: string
  username: string
  display_name: string
  points: number
  weighins: number
  diet_days: number
  streak: number
  is_me: boolean
}

export interface MyWellness {
  points_week: number
  points_month: number
  points_all: number
  weighin_streak: number
  weighed_today: boolean
  weighin_days: number
}

export interface WellnessAward {
  kind: 'diet' | 'progress'
  day: string
  points: number
}

export interface ExerciseStats {
  exercise: ExerciseId
  label: string
  kind: 'reps' | 'hold'
  workouts: number
  valid_reps: number
  rejected_reps: number
  seconds: number
  points: number
  best_reps: number
  best_seconds: number
}

export interface MyBadge extends BadgeInfo {
  metric: string
  threshold: number
  earned_at: string | null
}

export interface MyStats {
  totals: {
    points: number
    valid_reps: number
    rejected_reps: number
    /** Ripetizioni registrate a mano (non controllate dalla telecamera): servono a calcolare la precisione. */
    manual_reps?: number
    seconds: number
    workouts: number
    active_days: number
  }
  level: LevelInfo
  streak: { current: number; longest: number; trained_today: boolean }
  by_exercise: ExerciseStats[]
  badges: MyBadge[]
  week_points: number
  month_points: number
}

export interface LeaderRow {
  rank: number
  user_id: string
  username: string
  display_name: string
  points: number
  valid_reps: number
  plank_seconds: number
  workouts: number
  is_me: boolean
}

export interface RecapExercise {
  exercise: ExerciseId
  label: string
  kind: 'reps' | 'hold'
  points: number
  valid_reps: number
  rejected_reps: number
  seconds: number
  workouts: number
}

export interface Recap {
  period: RecapPeriod
  offset: number
  start: string
  end: string
  is_complete: boolean
  participants: number
  winner: LeaderRow | null
  winner_best_exercise: RecapExercise | null
  is_winner: boolean
  podium: LeaderRow[]
  me: { rank: number | null; points: number; valid_reps: number; plank_seconds: number; workouts: number; active_days: number }
  previous: { points: number; valid_reps: number; workouts: number }
  delta_points: number
  delta_pct: number | null
  best_exercise: RecapExercise | null
  by_exercise: RecapExercise[]
}

export interface Friend {
  friendship_id: string
  user_id: string
  username: string
  display_name: string
  status: 'pending' | 'accepted'
  direction: 'friend' | 'incoming' | 'outgoing'
}

export type FriendRequestResult = 'sent' | 'accepted' | 'already_friends' | 'already_sent' | 'not_found' | 'self'

export interface WorkoutRow {
  id: string
  exercise: ExerciseId
  valid_reps: number
  rejected_reps: number
  seconds: number
  points: number
  created_at: string
}
