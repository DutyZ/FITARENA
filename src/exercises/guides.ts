import type { ExerciseId } from './registry.ts'

export interface Guide {
  /** Da che lato va messo il telefono rispetto a chi si allena. */
  view: 'Di fianco' | 'Di fronte'
  /** Un campo per ogni cosa da sistemare. */
  rows: { label: string; text: string }[]
  tips: string[]
}

// Valori di partenza consigliati: vanno bene per iniziare, poi si aggiusta a occhio guardando
// l'indicatore "corpo intero" della schermata Allenamento.
export const GUIDES: Record<ExerciseId, Guide> = {
  pushup: {
    view: 'Di fianco',
    rows: [
      { label: 'Posizione', text: 'Di fianco (di profilo): così si vedono bene braccia e schiena.' },
      { label: 'Distanza', text: 'Circa 2 m dal punto in cui ti metti: devi entrare per intero, dalle mani ai piedi.' },
      { label: 'Altezza e angolo', text: 'Telefono a terra o su un rialzo basso (30-50 cm), dritto e non inclinato.' },
      { label: 'Orientamento', text: 'In orizzontale.' },
      { label: 'Inquadratura', text: 'Aspetta che “Corpo intero inquadrato” e “Luce sufficiente” siano verdi, poi parti con le braccia tese.' },
    ],
    tips: ['Evita il controluce (finestra alle tue spalle).', 'Abiti aderenti aiutano il riconoscimento.'],
  },
  squat: {
    view: 'Di fronte',
    rows: [
      {
        label: 'Posizione',
        text: 'Di fronte alla telecamera: serve per controllare le ginocchia. Di fianco conta la profondità ma non vede se le ginocchia cedono.',
      },
      { label: 'Distanza', text: 'Circa 2,5-3 m: devi entrare dalla testa ai piedi, anche quando scendi.' },
      { label: 'Altezza e angolo', text: 'Telefono all’altezza della vita o del petto (circa 1 m), dritto e non inclinato.' },
      { label: 'Orientamento', text: 'In verticale.' },
      { label: 'Inquadratura', text: 'Parti in piedi a gambe tese, con i piedi larghi come le spalle e un po’ di spazio sopra la testa.' },
    ],
    tips: ['Scendi finché le cosce sono circa parallele al pavimento.', 'Tieni le ginocchia sopra i piedi, senza stringerle.'],
  },
  situp: {
    view: 'Di fianco',
    rows: [
      { label: 'Posizione', text: 'Sdraiato di fianco alla telecamera (di profilo), su un tappetino.' },
      { label: 'Distanza', text: 'Circa 2 m: devi entrare dalla testa ai piedi, anche quando ti siedi.' },
      { label: 'Altezza e angolo', text: 'Telefono a terra o su un rialzo basso (30-40 cm), dritto e non inclinato.' },
      { label: 'Orientamento', text: 'In orizzontale.' },
      { label: 'Inquadratura', text: 'Piedi a terra, ginocchia piegate, e parti steso: il busto deve poter tornare giù ogni volta.' },
    ],
    tips: ['Per un crunch il busto sale meno: la soglia si regola in config.ts.', 'Non lasciare i piedi fuori dall’inquadratura.'],
  },
  lunge: {
    view: 'Di fronte',
    rows: [
      { label: 'Posizione', text: 'Di fronte alla telecamera (va bene anche di fianco): si vede il ginocchio che si piega.' },
      { label: 'Distanza', text: 'Circa 2,5-3 m: devi entrare dalla testa ai piedi, anche quando scendi.' },
      { label: 'Altezza e angolo', text: 'Telefono all’altezza della vita o del petto (circa 1 m), dritto e non inclinato.' },
      { label: 'Orientamento', text: 'In verticale.' },
      { label: 'Inquadratura', text: 'Parti in piedi a gambe tese. Fai un passo (avanti o indietro) e scendi finché il ginocchio davanti è a circa 90°.' },
    ],
    tips: ['Ogni discesa vale una ripetizione, con qualunque gamba: alternale.', 'Il busto resta dritto; se il ginocchio non scende abbastanza la ripetizione viene scartata.'],
  },
  bridge: {
    view: 'Di fianco',
    rows: [
      { label: 'Posizione', text: 'Sdraiato di fianco alla telecamera (di profilo), a pancia in su su un tappetino.' },
      { label: 'Distanza', text: 'Circa 2 m: devi entrare per intero, dalla testa ai piedi.' },
      { label: 'Altezza e angolo', text: 'Telefono a terra o su un rialzo basso (30-40 cm), dritto e non inclinato.' },
      { label: 'Orientamento', text: 'In orizzontale.' },
      { label: 'Inquadratura', text: 'Ginocchia piegate, piedi a terra. Solleva il bacino fino ad avere spalle, anche e ginocchia in linea retta, poi scendi.' },
    ],
    tips: ['Stringi i glutei in alto e fermati un attimo: il bacino deve salire abbastanza per essere valida.', 'Non lasciare i piedi fuori dall’inquadratura.'],
  },
  plank: {
    view: 'Di fianco',
    rows: [
      { label: 'Posizione', text: 'Di fianco (di profilo), sugli avambracci o sulle mani.' },
      { label: 'Distanza', text: 'Circa 2-2,5 m: devi entrare per intero, dalla testa ai piedi.' },
      { label: 'Altezza e angolo', text: 'Telefono a terra o su un rialzo basso (30-50 cm), dritto e non inclinato.' },
      { label: 'Orientamento', text: 'In orizzontale.' },
      {
        label: 'Inquadratura',
        text: 'Il cronometro parte dopo un attimo con il corpo in linea e si ferma se il bacino cala o sale troppo.',
      },
    ],
    tips: ['Guarda il cronometro e il messaggio di postura sotto il video.', 'Evita il controluce.'],
  },
}
