// Allenamenti da inviare quando torna la rete. Ogni allenamento ha un codice (clientId): se l'invio era già
// arrivato ma la risposta si è persa, il database riconosce il codice e non lo conta due volte.

export interface PendingWorkout {
  clientId: string
  exercise: string
  validReps: number
  rejectedReps: number
  seconds: number
  queuedAt: number
  /** Registrato senza telecamera. */
  manual?: boolean
}

export interface Store {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
}

const KEY = 'fitarena.pending-workouts'
/** Oltre questo numero non si accodano altri allenamenti (meglio dirlo che riempire la memoria). */
export const MAX_PENDING = 50

const isPending = (v: unknown): v is PendingWorkout => {
  if (typeof v !== 'object' || v === null) return false
  const o = v as Record<string, unknown>
  return (
    typeof o.clientId === 'string' &&
    typeof o.exercise === 'string' &&
    Number.isInteger(o.validReps) &&
    Number.isInteger(o.rejectedReps) &&
    Number.isInteger(o.seconds) &&
    typeof o.queuedAt === 'number' &&
    (o.manual === undefined || typeof o.manual === 'boolean')
  )
}

const defaultStore = (): Store | null => {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage
  } catch {
    return null
  }
}

export function readQueue(store: Store | null = defaultStore()): PendingWorkout[] {
  if (!store) return []
  try {
    const parsed: unknown = JSON.parse(store.getItem(KEY) ?? '[]')
    return Array.isArray(parsed) ? parsed.filter(isPending) : []
  } catch {
    return []
  }
}

function writeQueue(items: PendingWorkout[], store: Store | null) {
  try {
    store?.setItem(KEY, JSON.stringify(items))
  } catch {
    // memoria piena o modalità privata: l'allenamento resta solo in memoria finché l'app è aperta
  }
}

/** Aggiunge un allenamento in coda. false se la coda è piena. */
export function enqueue(item: PendingWorkout, store: Store | null = defaultStore()): boolean {
  const items = readQueue(store)
  if (items.some((i) => i.clientId === item.clientId)) return true
  if (items.length >= MAX_PENDING) return false
  writeQueue([...items, item], store)
  return true
}

export interface FlushResult {
  sent: number
  /** Ancora in coda (per esempio perché manca la rete). */
  kept: number
  /** Scartati perché il server li rifiuta in modo definitivo (valori non validi...). */
  dropped: number
}

/**
 * Invia gli allenamenti in coda, uno alla volta e in ordine. Si ferma al primo errore "da riprovare"
 * (rete assente, troppi invii): gli altri restano in coda. Un rifiuto definitivo scarta solo quell'allenamento.
 */
export async function flushQueue(
  submit: (item: PendingWorkout) => Promise<unknown>,
  isRetryable: (error: unknown) => boolean,
  store: Store | null = defaultStore(),
): Promise<FlushResult> {
  const items = readQueue(store)
  const remaining: PendingWorkout[] = []
  let sent = 0
  let dropped = 0
  let stopped = false
  for (const item of items) {
    if (stopped) {
      remaining.push(item)
      continue
    }
    try {
      await submit(item)
      sent++
    } catch (e) {
      if (isRetryable(e)) {
        stopped = true
        remaining.push(item)
      } else {
        dropped++
      }
    }
  }
  writeQueue(remaining, store)
  return { sent, kept: remaining.length, dropped }
}

/** Errori che hanno senso riprovare più tardi. */
export const isRetryableCode = (code: string | undefined) => code === 'network' || code === 'rate_limited' || code === 'unknown'
