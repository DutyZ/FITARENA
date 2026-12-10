// Parte "pura" delle edizioni (nessuna dipendenza da Vite): serve sia all'app sia agli script di costruzione.
//   • privata: FitArena (tu e i tuoi amici)
//   • pubblica: ValidRep (versione per gli store)

export type Edition = 'private' | 'public'

/** Qualunque valore diverso da "public" è l'edizione privata: così la tua app non cambia mai per errore. */
export function editionOf(value: unknown): Edition {
  return value === 'public' ? 'public' : 'private'
}

/** Il nome dell'app in ciascuna edizione. Per cambiarlo basta modificare qui. */
export const APP_NAMES: Record<Edition, string> = { private: 'FitArena', public: 'ValidRep' }
