// Catalogo degli esercizi a corpo libero usati nella scheda. Per aggiungerne uno basta una riga qui.
//
// • "tier" = difficoltà (1 = base … 5 = molto difficile): la scheda sale di livello ogni 2 settimane.
// • "trackAs" = esercizio che la telecamera sa contare (le varianti si contano come quello di base);
//   senza trackAs l'esercizio si fa "a occhio": la scheda mostra come si fa, ma non conta i punti.
import type { ExerciseId } from '../exercises/registry.ts'
import type { FitnessLevel } from './body.ts'

/** Gruppo muscolare: serve a bilanciare le sedute (non solo piegamenti!). */
export type Category = 'push' | 'legs' | 'core' | 'back'

export const CATEGORY_LABEL: Record<Category, string> = { push: 'Spinta', legs: 'Gambe', core: 'Addominali', back: 'Schiena e glutei' }

export interface PlanExercise {
  id: string
  label: string
  category: Category
  tier: 1 | 2 | 3 | 4 | 5
  kind: 'reps' | 'hold'
  /** Ripetizioni (o secondi, se kind = 'hold') per serie, per livello, alla prima settimana. */
  amount: Record<FitnessLevel, number>
  /** Si ripete da entrambi i lati (o per gamba): la quantità è per lato. */
  perSide?: boolean
  /** Esercizio ad alto consumo cardio: lo salto per chi vuole mettere massa. */
  cardio?: boolean
  /** Quale esercizio riconosciuto dalla telecamera lo conta. */
  trackAs?: ExerciseId
  howTo: string
}

const amount = (b: number, i: number, a: number): Record<FitnessLevel, number> => ({ beginner: b, intermediate: i, advanced: a })

export const CATALOG: readonly PlanExercise[] = [
  // ───── Spinta ─────
  { id: 'pushup', label: 'Piegamenti', category: 'push', tier: 1, kind: 'reps', amount: amount(6, 12, 20), trackAs: 'pushup', howTo: 'Mani sotto le spalle, corpo in linea retta. Scendi finché i gomiti sono a 90°, poi risali.' },
  { id: 'wide_pushup', label: 'Piegamenti larghi', category: 'push', tier: 2, kind: 'reps', amount: amount(6, 10, 16), trackAs: 'pushup', howTo: 'Come i piegamenti, ma con le mani più larghe delle spalle: lavora di più il petto.' },
  { id: 'diamond_pushup', label: 'Piegamenti diamante', category: 'push', tier: 3, kind: 'reps', amount: amount(4, 8, 14), trackAs: 'pushup', howTo: 'Mani vicine sotto il petto, con pollici e indici che formano un diamante. Gomiti stretti al corpo: lavorano di più i tricipiti.' },
  { id: 'pike_pushup', label: 'Piegamenti a V (pike)', category: 'push', tier: 3, kind: 'reps', amount: amount(4, 8, 12), howTo: 'Corpo a "V" rovesciata, bacino in alto. Piega i gomiti portando la testa verso terra: lavorano le spalle.' },
  { id: 'decline_pushup', label: 'Piegamenti con piedi rialzati', category: 'push', tier: 4, kind: 'reps', amount: amount(5, 9, 14), howTo: 'Piedi su una sedia o un gradino, mani a terra. Più sono alti i piedi, più è difficile: lavorano le spalle e la parte alta del petto.' },
  { id: 'archer_pushup', label: 'Piegamenti arciere', category: 'push', tier: 5, kind: 'reps', amount: amount(3, 6, 10), perSide: true, howTo: 'Mani molto larghe: scendi verso una mano tenendo l’altro braccio teso, poi cambia lato. Quasi un piegamento a un braccio.' },

  // ───── Gambe ─────
  { id: 'squat', label: 'Squat', category: 'legs', tier: 1, kind: 'reps', amount: amount(10, 18, 30), trackAs: 'squat', howTo: 'Piedi alla larghezza delle spalle, scendi come per sederti con la schiena dritta, ginocchia in linea con i piedi.' },
  { id: 'sumo_squat', label: 'Squat sumo', category: 'legs', tier: 2, kind: 'reps', amount: amount(10, 16, 25), trackAs: 'squat', howTo: 'Piedi molto larghi e punte in fuori: lavorano di più l’interno coscia e i glutei.' },
  { id: 'reverse_lunge', label: 'Affondi indietro', category: 'legs', tier: 2, kind: 'reps', amount: amount(6, 10, 16), perSide: true, trackAs: 'lunge', howTo: 'Fai un passo indietro e scendi finché il ginocchio dietro sfiora terra, poi torna su. Alterna le gambe.' },
  { id: 'pause_squat', label: 'Squat con pausa', category: 'legs', tier: 3, kind: 'reps', amount: amount(6, 10, 16), trackAs: 'squat', howTo: 'Come lo squat, ma resta fermo 2 secondi in basso prima di risalire: il muscolo lavora molto di più.' },
  { id: 'jump_squat', label: 'Squat con salto', category: 'legs', tier: 4, kind: 'reps', amount: amount(6, 10, 16), cardio: true, howTo: 'Scendi in squat e salta più in alto che puoi, atterrando morbido. Allena potenza e fiato.' },
  { id: 'bulgarian', label: 'Squat bulgaro', category: 'legs', tier: 5, kind: 'reps', amount: amount(5, 8, 12), perSide: true, howTo: 'Piede dietro appoggiato su una sedia, scendi sulla gamba davanti. È molto impegnativo: parti piano.' },

  // ───── Addominali ─────
  { id: 'situp', label: 'Addominali', category: 'core', tier: 1, kind: 'reps', amount: amount(8, 15, 25), trackAs: 'situp', howTo: 'Sdraiato, ginocchia piegate, solleva il busto senza tirarti il collo, poi scendi controllando.' },
  { id: 'plank', label: 'Plank', category: 'core', tier: 1, kind: 'hold', amount: amount(20, 40, 75), trackAs: 'plank', howTo: 'Sugli avambracci, corpo in linea retta dalla testa ai talloni. Non far cadere il bacino.' },
  { id: 'leg_raise', label: 'Sollevamento gambe', category: 'core', tier: 2, kind: 'reps', amount: amount(6, 10, 16), howTo: 'Sdraiato, gambe tese: sollevale fino a 90° e scendi lente senza toccare terra. Lavora gli addominali bassi.' },
  { id: 'bicycle', label: 'Bicicletta', category: 'core', tier: 2, kind: 'reps', amount: amount(10, 20, 30), perSide: true, howTo: 'Sdraiato, porta il gomito verso il ginocchio opposto alternando i lati, come se pedalassi.' },
  { id: 'side_plank', label: 'Plank laterale', category: 'core', tier: 3, kind: 'hold', amount: amount(15, 30, 50), perSide: true, howTo: 'Di fianco, appoggiato sull’avambraccio, bacino alto e corpo in linea. Lavora i fianchi.' },
  { id: 'mountain_climber', label: 'Scalatore', category: 'core', tier: 3, kind: 'reps', amount: amount(20, 30, 45), cardio: true, howTo: 'In posizione da piegamento, porta le ginocchia al petto alternandole, veloce. Allena anche il fiato.' },
  { id: 'hollow_hold', label: 'Hollow hold', category: 'core', tier: 4, kind: 'hold', amount: amount(10, 20, 35), howTo: 'Sdraiato, schiena schiacciata a terra, solleva spalle e gambe tese e resta a "banana". Molto duro per gli addominali.' },
  { id: 'v_up', label: 'V-up', category: 'core', tier: 5, kind: 'reps', amount: amount(5, 10, 16), howTo: 'Sdraiato, solleva insieme busto e gambe tese cercando di toccare i piedi con le mani, poi scendi.' },

  // ───── Schiena e glutei ─────
  { id: 'glute_bridge', label: 'Ponte glutei', category: 'back', tier: 1, kind: 'reps', amount: amount(10, 16, 25), trackAs: 'bridge', howTo: 'Sdraiato, ginocchia piegate: solleva il bacino stringendo i glutei, fermati un secondo in alto e scendi.' },
  { id: 'superman', label: 'Superman', category: 'back', tier: 2, kind: 'reps', amount: amount(8, 12, 16), howTo: 'A pancia in giù, solleva insieme braccia e gambe tese, resta un secondo e scendi. Rinforza la schiena.' },
  { id: 'bird_dog', label: 'Bird dog', category: 'back', tier: 3, kind: 'reps', amount: amount(8, 12, 16), perSide: true, howTo: 'A quattro zampe, allunga un braccio e la gamba opposta in linea con il corpo, resta fermo, poi cambia lato.' },
  { id: 'single_leg_bridge', label: 'Ponte a una gamba', category: 'back', tier: 4, kind: 'reps', amount: amount(6, 10, 14), perSide: true, howTo: 'Come il ponte glutei, ma con una gamba tesa in aria: i glutei lavorano il doppio.' },
]

const BY_ID = new Map(CATALOG.map((e) => [e.id, e]))

export function exerciseById(id: string): PlanExercise {
  const e = BY_ID.get(id)
  if (!e) throw new Error(`Esercizio sconosciuto: ${id}`)
  return e
}
