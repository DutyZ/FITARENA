import type { BadgeInfo, SubmitResult } from './types.ts'

/** Un momento di festa a schermo intero, mostrato uno dopo l'altro. */
export type Celebration =
  | { kind: 'level'; level: number; name: string }
  | { kind: 'badge'; badge: BadgeInfo }

/** Cosa festeggiare dopo un salvataggio: prima il nuovo livello (se c'è), poi ogni badge nuovo. */
export function celebrationsFor(result: SubmitResult): Celebration[] {
  const out: Celebration[] = []
  if (result.leveled_up && result.level.level !== null && result.level.name) {
    out.push({ kind: 'level', level: result.level.level, name: result.level.name })
  }
  for (const badge of result.new_badges) out.push({ kind: 'badge', badge })
  return out
}
