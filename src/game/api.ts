import { requireClient } from '../lib/supabase.ts'
import { parseManualRules, type ManualRules } from './manual.ts'
import type {
  ExerciseRule,
  Friend,
  FriendRequestResult,
  Challenge,
  LeaderRow,
  MyWellness,
  WellnessAward,
  WellnessRow,
  MyStats,
  Period,
  Recap,
  RecapPeriod,
  SubmitResult,
  WorkoutRow,
} from './types.ts'

/** Errore dell'API con un messaggio già pronto da mostrare all'utente. */
export class GameApiError extends Error {
  readonly code: string

  constructor(code: string, cause?: unknown) {
    super(messageFor(code), { cause })
    this.name = 'GameApiError'
    this.code = code
  }
}

const MESSAGES: Record<string, string> = {
  not_authenticated: 'Devi accedere per farlo.',
  unknown_exercise: 'Esercizio non riconosciuto.',
  invalid_values: 'Valori non validi: l’allenamento non è stato salvato.',
  empty_workout: 'Non c’è nulla da salvare.',
  too_many_reps: 'Troppe ripetizioni in un solo allenamento: salva più spesso.',
  too_long: 'Allenamento troppo lungo per essere salvato.',
  rate_limited: 'Hai salvato troppi allenamenti in poco tempo. Riprova tra un po’.',
  invalid_period: 'Periodo non valido.',
  supabase_not_configured: 'Supabase non è configurato (vedi docs/SUPABASE.md).',
  invalid_profile: 'Qualche dato non è valido: controlla età, altezza e pesi.',
  target_too_low: 'L’obiettivo di peso è troppo basso per la tua altezza.',
  too_many_meals: 'Hai già registrato troppi pasti oggi.',
  ai_rate_limited: 'Hai fatto troppe stime in poco tempo. Riprova tra un po’.',
  ai_not_configured: 'La stima delle calorie non è ancora attivata (vedi docs/FOTO-PASTI.md).',
  ai_refused: 'Non posso analizzare questa richiesta.',
  ai_busy: 'Il servizio è molto richiesto in questo momento. Riprova tra poco.',
  ai_failed: 'Non sono riuscito a fare la stima. Riprova (con una foto, magari con più luce).',
  not_food: 'Nella foto non vedo del cibo. Riprova inquadrando il piatto.',
  bad_request: 'La foto non è valida. Riprova con un’altra.',
  not_a_friend: 'Puoi sfidare solo i tuoi amici.',
  confirmation_mismatch: 'Il nome utente scritto non corrisponde: non ho cancellato nulla.',
  queue_full: 'Sei offline e ci sono troppi allenamenti in attesa: aspetta di tornare online.',
  manual_cap_reached: 'Hai raggiunto il limite di punti di oggi per gli allenamenti senza telecamera. Con la telecamera puoi continuare.',
  too_many_favorites: 'Hai già 30 preferiti: toglierne uno per aggiungerne altri.',
  too_many_challenges: 'Hai già troppe sfide in corso: aspetta che finisca una.',
}

function messageFor(code: string): string {
  return MESSAGES[code] ?? 'Qualcosa è andato storto. Controlla la connessione e riprova.'
}

/** Il codice di errore: i messaggi delle funzioni SQL sono proprio i codici (es. "rate_limited"). */
export function codeOf(error: { message?: string }): string {
  const message = error.message ?? ''
  return message in MESSAGES ? message : /fetch|network|failed/i.test(message) ? 'network' : 'unknown'
}

export async function rpc<T>(fn: string, args?: Record<string, unknown>): Promise<T> {
  const { data, error } = await requireClient().rpc(fn, args)
  if (error) throw new GameApiError(codeOf(error), error)
  return data as T
}

// ───────────── Regole e salvataggio ─────────────

export async function fetchExerciseRules(): Promise<ExerciseRule[]> {
  const { data, error } = await requireClient().from('exercise_rules').select('*')
  if (error) throw new GameApiError(codeOf(error), error)
  return data as ExerciseRule[]
}

/** Le regole degli allenamenti a mano (percentuale dei punti e tetto giornaliero), dalle impostazioni del gioco. */
export async function fetchManualRules(): Promise<ManualRules> {
  const { data, error } = await requireClient().from('game_settings').select('key, value')
  if (error) throw new GameApiError(codeOf(error), error)
  return parseManualRules((data ?? []) as { key: string; value: string }[])
}

/** Salva un allenamento. I punti NON si passano: li calcola il database. */
export function submitWorkout(exercise: string, validReps: number, rejectedReps: number, seconds: number, clientId?: string, manual = false): Promise<SubmitResult> {
  return rpc<SubmitResult>('submit_workout', {
    p_client_id: clientId ?? null,
    p_manual: manual,
    p_exercise: exercise,
    p_valid_reps: validReps,
    p_rejected_reps: rejectedReps,
    p_seconds: seconds,
  })
}

// ───────────── Statistiche, classifiche, recap ─────────────

export const fetchMyStats = () => rpc<MyStats>('my_stats')
export const fetchLeaderboard = (period: Period) => rpc<LeaderRow[]>('leaderboard', { p_period: period })
export const fetchRecap = (period: RecapPeriod, offset: number) => rpc<Recap>('recap', { p_period: period, p_offset: offset })

export async function fetchRecentWorkouts(limit = 15): Promise<WorkoutRow[]> {
  const { data, error } = await requireClient()
    .from('workouts')
    .select('id, exercise, valid_reps, rejected_reps, seconds, points, created_at')
    .order('created_at', { ascending: false })
    .limit(limit)
  if (error) throw new GameApiError(codeOf(error), error)
  return data as WorkoutRow[]
}

// ───────────── Costanza: pesate, dieta e punti ─────────────

export const fetchMyWellness = () => rpc<MyWellness>('my_wellness')
export const fetchWellnessBoard = (period: Period) => rpc<WellnessRow[]>('wellness_leaderboard', { p_period: period })

/** Assegna i punti maturati (giorni con le calorie giuste, settimana nella direzione giusta). */
export const claimWellness = () => rpc<{ awarded: WellnessAward[]; total: number }>('claim_wellness')

// ───────────── Sfide ─────────────

export const listChallenges = () => rpc<Challenge[]>('list_challenges')

/** `exercise` null = tutti gli esercizi (vince chi fa più punti). */
export const createChallenge = (exercise: string | null, days: number, usernames: string[]) =>
  rpc<{ id: string; invited: number }>('create_challenge', { p_exercise: exercise, p_days: days, p_usernames: usernames })

export const respondChallenge = (id: string, accept: boolean) => rpc<null>('respond_challenge', { p_id: id, p_accept: accept })
export const leaveChallenge = (id: string) => rpc<null>('leave_challenge', { p_id: id })

// ───────────── Inviti con link ─────────────

export type InviteResult = 'accepted' | 'already_friends' | 'self' | 'not_found'

export const getMyInviteCode = () => rpc<string>('get_my_invite_code')
export const regenerateInviteCode = () => rpc<string>('regenerate_invite_code')

/** Chi ti ha invitato (si può chiamare anche prima di accedere). null se il codice non esiste. */
export async function previewInvite(code: string): Promise<string | null> {
  const r = await rpc<{ display_name: string } | null>('invite_preview', { p_code: code })
  return r?.display_name ?? null
}

export const acceptInvite = (code: string) => rpc<{ result: InviteResult; display_name?: string; username?: string }>('accept_invite', { p_code: code })

// ───────────── Amici ─────────────

export const listFriends = () => rpc<Friend[]>('list_friends')

export async function sendFriendRequest(username: string): Promise<FriendRequestResult> {
  const r = await rpc<{ result: FriendRequestResult }>('send_friend_request', { p_username: username })
  return r.result
}

export const respondFriendRequest = (friendshipId: string, accept: boolean) =>
  rpc<null>('respond_friend_request', { p_id: friendshipId, p_accept: accept })

export const removeFriend = (friendshipId: string) => rpc<null>('remove_friend', { p_id: friendshipId })

// ───────────── Profilo ─────────────

export async function fetchMyProfile(): Promise<{ username: string; display_name: string }> {
  const client = requireClient()
  const { data: userData } = await client.auth.getUser()
  const id = userData.user?.id
  if (!id) throw new GameApiError('not_authenticated')
  const { data, error } = await client.from('profiles').select('username, display_name').eq('id', id).single()
  if (error) throw new GameApiError(codeOf(error), error)
  return data as { username: string; display_name: string }
}

export async function updateDisplayName(displayName: string): Promise<void> {
  const client = requireClient()
  const { data: userData } = await client.auth.getUser()
  const id = userData.user?.id
  if (!id) throw new GameApiError('not_authenticated')
  const { error } = await client.from('profiles').update({ display_name: displayName.trim() }).eq('id', id)
  if (error) throw new GameApiError(codeOf(error), error)
}

export async function isUsernameAvailable(username: string): Promise<boolean> {
  return rpc<boolean>('username_available', { p_username: username })
}

// ───────────── I miei dati ─────────────

export const exportMyData = () => rpc<Record<string, unknown>>('export_my_data')

/** Cancella l'account e tutti i dati. `username` va riscritto per conferma. */
export const deleteMyAccount = (username: string) => rpc<null>('delete_my_account', { p_confirm: username })

// ───────────── Tutorial ─────────────

export const fetchTutorialDone = (version: number) => rpc<boolean>('tutorial_status', { p_version: version })
export const completeTutorial = (version: number) => rpc<null>('complete_tutorial', { p_version: version })
