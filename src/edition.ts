// Due edizioni dello stesso codice:
//  • "private" (di partenza): l'app di adesso, per te e i tuoi amici. Tutto gratis, con la chiave gratuita di Gemini.
//  • "public": quella per gli store. Le calorie da foto/testo sono una funzione Premium (non ancora attiva) e,
//    registrandosi, si dà il consenso al trattamento dei dati di salute.
// Si sceglie con la variabile VITE_EDITION=public al momento della costruzione (su Vercel, nel progetto pubblico).

export type Edition = 'private' | 'public'

/** Qualunque valore diverso da "public" è l'edizione privata: così la tua app non cambia mai per errore. */
export function editionOf(value: unknown): Edition {
  return value === 'public' ? 'public' : 'private'
}

export const EDITION: Edition = editionOf(import.meta.env.VITE_EDITION)
export const IS_PUBLIC = EDITION === 'public'

/** Stima delle calorie con l'IA (foto o testo). Nella versione pubblica è bloccata finché non c'è l'abbonamento. */
export const AI_MEALS_ENABLED = !IS_PUBLIC

/** Pagine legali (file statici in /public), richieste dagli store. */
export const LEGAL_LINKS = [
  { label: 'Privacy', href: '/privacy.html' },
  { label: 'Termini', href: '/terms.html' },
  { label: 'Elimina account', href: '/delete-account.html' },
] as const
