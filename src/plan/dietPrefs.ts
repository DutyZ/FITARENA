// Le scelte della dieta (vegetariano, pasti cambiati, pasti già mangiati) restano sul telefono.
import { SLOTS, type Slot } from './foods.ts'

export interface DietPrefs {
  vegetarian: boolean
  /** I pasti che fai (almeno uno): chi salta la colazione o lo spuntino li toglie. */
  slots: Slot[]
  /** giorno ("2026-12-10") → pasto → id della ricetta scelta */
  picks: Record<string, Partial<Record<Slot, string>>>
  /** giorno → pasti già segnati come mangiati */
  eaten: Record<string, Slot[]>
}

export interface Store {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
}

const KEY = 'fitarena.diet'
/** Dopo tanti giorni le scelte vecchie si dimenticano. */
export const KEEP_DAYS = 14

export const ALL_SLOTS: Slot[] = [...SLOTS]

const empty = (): DietPrefs => ({ vegetarian: false, slots: [...ALL_SLOTS], picks: {}, eaten: {} })

const isDay = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s)
const isSlot = (s: unknown): s is Slot => typeof s === 'string' && (SLOTS as readonly string[]).includes(s)

const defaultStore = (): Store | null => {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage
  } catch {
    return null
  }
}

/** Legge le scelte; ignora tutto ciò che non ha la forma giusta. */
export function loadDietPrefs(store: Store | null = defaultStore()): DietPrefs {
  if (!store) return empty()
  try {
    const raw: unknown = JSON.parse(store.getItem(KEY) ?? '{}')
    if (typeof raw !== 'object' || raw === null) throw new Error('forma')
    const o = raw as Record<string, unknown>
    const picks: DietPrefs['picks'] = {}
    if (typeof o.picks === 'object' && o.picks !== null) {
      for (const [day, v] of Object.entries(o.picks)) {
        if (!isDay(day) || typeof v !== 'object' || v === null) continue
        const clean: Partial<Record<Slot, string>> = {}
        for (const [slot, id] of Object.entries(v)) if (isSlot(slot) && typeof id === 'string') clean[slot] = id
        picks[day] = clean
      }
    }
    const eaten: DietPrefs['eaten'] = {}
    if (typeof o.eaten === 'object' && o.eaten !== null) {
      for (const [day, v] of Object.entries(o.eaten)) if (isDay(day) && Array.isArray(v)) eaten[day] = v.filter(isSlot)
    }
    // pasti scelti: solo valori validi, nell'ordine della giornata; se non ne resta nessuno, tutti
    const chosen = Array.isArray(o.slots) ? SLOTS.filter((s) => (o.slots as unknown[]).includes(s)) : []
    return { vegetarian: o.vegetarian === true, slots: chosen.length > 0 ? chosen : [...ALL_SLOTS], picks, eaten }
  } catch {
    return empty()
  }
}

/** Salva, dimenticando i giorni più vecchi di KEEP_DAYS rispetto a `today`. */
export function saveDietPrefs(prefs: DietPrefs, today: string, store: Store | null = defaultStore()) {
  const limit = new Date(`${today}T00:00:00Z`).getTime() - KEEP_DAYS * 86_400_000
  const recent = <T,>(m: Record<string, T>) => Object.fromEntries(Object.entries(m).filter(([d]) => new Date(`${d}T00:00:00Z`).getTime() >= limit))
  try {
    store?.setItem(KEY, JSON.stringify({ vegetarian: prefs.vegetarian, slots: prefs.slots, picks: recent(prefs.picks), eaten: recent(prefs.eaten) }))
  } catch {
    // memoria piena o modalità privata: le scelte valgono finché l'app resta aperta
  }
}

/** "2026-12-10" nell'ora locale del telefono. */
export function isoDay(date: Date): string {
  const p = (n: number) => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${p(date.getMonth() + 1)}-${p(date.getDate())}`
}

/** Il lunedì della settimana di `date` (ora locale, a mezzanotte). */
export function weekMonday(date: Date): Date {
  const d = new Date(date.getFullYear(), date.getMonth(), date.getDate())
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7))
  return d
}

/** Numero di settimana dall'inizio del 2024: serve a cambiare il giro dei menu da una settimana all'altra. */
export function weekSeed(date: Date): number {
  return Math.floor((weekMonday(date).getTime() - new Date(2024, 0, 1).getTime()) / (7 * 86_400_000))
}
