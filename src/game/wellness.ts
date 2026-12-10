// Piccole funzioni pure per la classifica "Costanza" (si provano senza schermo).
import type { WellnessAward, WellnessRow } from './types.ts'

export interface Rivalry {
  /** Chi ti precede (il più vicino sopra di te), se c'è. */
  ahead: WellnessRow | null
  gapToAhead: number
  /** Chi ti segue (il più vicino sotto di te), se c'è. */
  behind: WellnessRow | null
  gapToBehind: number
  rank: number
  total: number
}

/** Con chi sei in sfida: chi devi superare e chi ti sta alle spalle. null se non sei in classifica. */
export function rivalry(rows: readonly WellnessRow[], meId: string): Rivalry | null {
  const sorted = [...rows].sort((a, b) => b.points - a.points || a.rank - b.rank)
  const idx = sorted.findIndex((r) => r.user_id === meId)
  if (idx < 0) return null
  const me = sorted[idx]
  // a pari punti non si "supera" nessuno: ahead/behind sono solo chi ha punti diversi
  const ahead = [...sorted.slice(0, idx)].reverse().find((r) => r.points > me.points) ?? null
  const behind = sorted.slice(idx + 1).find((r) => r.points < me.points) ?? null
  return {
    ahead,
    gapToAhead: ahead ? ahead.points - me.points : 0,
    behind,
    gapToBehind: behind ? me.points - behind.points : 0,
    rank: 1 + sorted.filter((r) => r.points > me.points).length,
    total: sorted.length,
  }
}

/** Frase di sfida per la classifica. */
export function rivalryText(r: Rivalry): string {
  if (r.total <= 1) return 'Sei solo in classifica: aggiungi un amico per sfidarlo!'
  if (!r.ahead && r.behind) return `Sei in testa! ${r.behind.display_name} è a soli ${r.gapToBehind} punti: non mollare.`
  if (!r.ahead) return 'Siete pari: il primo che fa un punto passa in testa!'
  return `${r.rank}º posto: ti mancano ${r.gapToAhead} punti per superare ${r.ahead.display_name}.`
}

/** Testo per i punti appena assegnati ("ieri +6: calorie giuste"). */
export function awardsText(awards: readonly WellnessAward[]): string {
  if (awards.length === 0) return ''
  const total = awards.reduce((t, a) => t + a.points, 0)
  const diet = awards.filter((a) => a.kind === 'diet')
  const progress = awards.some((a) => a.kind === 'progress')
  const parts: string[] = []
  if (diet.length > 0) parts.push(diet.length === 1 ? 'calorie giuste' : `${diet.length} giorni con le calorie giuste`)
  if (progress) parts.push('settimana nella direzione giusta')
  return `+${total} punti costanza: ${parts.join(' e ')}!`
}
