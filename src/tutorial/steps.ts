// Il tutorial che ogni utente vede una volta (e può rivedere dal Profilo).
// Per cambiarlo basta modificare questa lista; se i contenuti cambiano molto, alza TUTORIAL_VERSION
// e tutti lo rivedranno una volta.
import { APP_NAME } from '../edition.ts'

export const TUTORIAL_VERSION = 1

export type Art = { kind: 'emoji'; value: string } | { kind: 'demos'; ids: readonly string[] }

export interface TutorialStep {
  id: string
  title: string
  /** Paragrafi brevi. */
  body: readonly string[]
  art: Art
}

export const TUTORIAL_STEPS: readonly TutorialStep[] = [
  {
    id: 'welcome',
    title: `Benvenuto in ${APP_NAME}`,
    art: { kind: 'emoji', value: '💪' },
    body: [
      'Ti alleni a corpo libero davanti alla telecamera del telefono e l’app conta le ripetizioni per te.',
      'Conta solo quelle fatte bene: “12 fatte, 10 valide”. Così la classifica tra amici è onesta.',
      'Il video resta sul tuo telefono: non viene mai caricato.',
    ],
  },
  {
    id: 'phone',
    title: 'Come mettere il telefono',
    art: { kind: 'emoji', value: '📱' },
    body: [
      'Poggialo a terra (o su un rialzo basso), dritto, a circa 2 metri da te.',
      'Piegamenti, addominali, plank e ponte: di profilo. Squat e affondi: di fronte.',
      'Aspetta che compaiano “Corpo intero inquadrato” e “Luce sufficiente”, poi parti. Se hai dubbi, in Allenamento c’è la guida con le istruzioni di ogni esercizio.',
    ],
  },
  {
    id: 'exercises',
    title: 'Sei esercizi, tutti con un esempio',
    art: { kind: 'demos', ids: ['pushup', 'squat', 'situp', 'plank', 'lunge', 'bridge'] },
    body: [
      'Piegamenti, squat, addominali, plank, affondi e ponte glutei. Per ognuno trovi l’esempio animato e un link per guardare un video.',
      'Se una ripetizione non va bene (non sei sceso abbastanza, schiena inarcata…) viene scartata e l’app ti dice perché.',
      'Alla fine premi “Salva allenamento”: i punti li calcola il server, nessuno può barare.',
      'Non vuoi usare la telecamera? Scegli “Senza telecamera” in Allenamento: conti tu con un tocco o un cronometro, ma i punti valgono la metà e c’è un limite al giorno. Oppure “Con coach”: scegli gli esercizi e ti seguo io a voce, con 3-2-1, conto delle ripetizioni e pause.',
    ],
  },
  {
    id: 'points',
    title: 'Punti, livelli e serie',
    art: { kind: 'emoji', value: '🔥' },
    body: [
      '1 punto per ogni ripetizione valida, 1 punto ogni 5 secondi di plank.',
      'Salendo di punti cambi livello e sblocchi i badge. Allenarti ogni giorno fa crescere la tua serie 🔥.',
      'Se non c’è rete, l’allenamento resta sul telefono e parte da solo appena torna la connessione.',
    ],
  },
  {
    id: 'plan',
    title: 'Il tuo piano: scheda, dieta e calorie',
    art: { kind: 'emoji', value: '🗓️' },
    body: [
      'In “Piano” inserisci età, altezza, peso e il peso che vuoi raggiungere: l’app prepara la scheda di allenamento (si rinnova da sola ogni 2 settimane) e le calorie giuste per te.',
      'In “Dieta” trovi un menu per ogni giorno, con i pasti che scegli tu (anche uno solo abbondante). Con una foto del piatto, o scrivendo cosa hai mangiato, l’app stima le calorie.',
      'Sono stime orientative, non consigli medici.',
    ],
  },
  {
    id: 'weighin',
    title: 'Pesati ogni mattina',
    art: { kind: 'emoji', value: '⚖️' },
    body: [
      'Pesati sempre alla stessa ora, meglio appena sveglio. Scegli l’ora e metti il promemoria nel calendario.',
      'Ogni pesata dà punti costanza; altri punti per i giorni con le calorie giuste e per la settimana nella direzione giusta.',
      'Dalle pesate e dai pasti l’app stima quante calorie consumi davvero.',
    ],
  },
  {
    id: 'friends',
    title: 'Sfida i tuoi amici',
    art: { kind: 'emoji', value: '🏆' },
    body: [
      'In “Classifica” crei un link d’invito e lo mandi su WhatsApp: chi lo apre e accede diventa tuo amico.',
      'Trovi la classifica degli allenamenti, quella della “Costanza” (pesate e dieta) e le sfide a tempo: chi fa più ripetizioni in pochi giorni vince.',
      'Gli amici vedono solo i punti: mai il tuo peso né le tue calorie.',
    ],
  },
  {
    id: 'privacy',
    title: 'La tua privacy',
    art: { kind: 'emoji', value: '🔒' },
    body: [
      'Il video della telecamera non lascia mai il telefono.',
      'Se usi la foto del piatto, quella foto viene inviata a Google (Gemini) per la stima: fotografa solo il piatto.',
      'Dal Profilo puoi scaricare tutti i tuoi dati o cancellare l’account quando vuoi.',
    ],
  },
]

const KEY = (userId: string, version: number) => `fitarena.tutorial.v${version}.${userId}`

export interface Store {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
}

const defaultStore = (): Store | null => {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage
  } catch {
    return null
  }
}

/** Su questo telefono, questo account ha già fatto il tutorial? (evita di chiedere al server a ogni apertura) */
export function tutorialDoneHere(userId: string, version = TUTORIAL_VERSION, store: Store | null = defaultStore()): boolean {
  try {
    return store?.getItem(KEY(userId, version)) === '1'
  } catch {
    return false
  }
}

export function markTutorialDoneHere(userId: string, version = TUTORIAL_VERSION, store: Store | null = defaultStore()) {
  try {
    store?.setItem(KEY(userId, version), '1')
  } catch {
    // modalità privata: sul server resta segnato comunque
  }
}
