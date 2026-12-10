// Piccole funzioni pure per mostrare le sfide (si provano senza schermo).
import type { Challenge } from './types.ts'

/** "finisce tra 3 giorni", "finisce tra 5 ore", "finita". */
export function remainingText(endsAt: string, now: Date = new Date()): string {
  const ms = new Date(endsAt).getTime() - now.getTime()
  if (ms <= 0) return 'finita'
  const hours = Math.ceil(ms / 3_600_000)
  if (hours < 1) return 'finisce a breve'
  if (hours < 24) return `finisce tra ${hours} ${hours === 1 ? 'ora' : 'ore'}`
  const days = Math.ceil(hours / 24)
  return `finisce tra ${days} ${days === 1 ? 'giorno' : 'giorni'}`
}

/** "12 ripetizioni", "90 s", "35 punti". */
export function scoreText(metric: Challenge['metric'], n: number): string {
  if (metric === 'seconds') return n >= 60 ? `${Math.floor(n / 60)} min ${n % 60} s` : `${n} s`
  const word = metric === 'points' ? (n === 1 ? 'punto' : 'punti') : n === 1 ? 'ripetizione' : 'ripetizioni'
  return `${n} ${word}`
}

/** Posizione (1 = in testa) di un utente tra chi ha accettato, e distacco dal primo. null se non partecipa. */
export function standing(c: Challenge, userId: string): { rank: number; total: number; behind: number } | null {
  const players = c.members.filter((m) => m.status === 'accepted')
  const mine = players.find((m) => m.user_id === userId)
  if (!mine) return null
  const best = Math.max(...players.map((m) => m.score))
  // a parità di punteggio si condivide la stessa posizione
  const rank = 1 + players.filter((m) => m.score > mine.score).length
  return { rank, total: players.length, behind: best - mine.score }
}

/** Chi è in testa (più persone se pari), solo se qualcuno ha segnato qualcosa. */
export function leaders(c: Challenge): string[] {
  const players = c.members.filter((m) => m.status === 'accepted')
  const best = Math.max(0, ...players.map((m) => m.score))
  return best === 0 ? [] : players.filter((m) => m.score === best).map((m) => m.display_name)
}
