// Link d'invito: https://tuo-sito/?invite=CODICE. Funzioni pure (si provano senza telefono).
import { APP_NAME } from '../edition.ts'

/** Il codice è di 12 caratteri esadecimali minuscoli (lo genera il database). */
export const INVITE_RE = /^[a-f0-9]{12}$/

const PARAM = 'invite'
const KEY = 'fitarena.pending-invite'

export interface Store {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
  removeItem(key: string): void
}

const defaultStore = (): Store | null => {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage
  } catch {
    return null
  }
}

/** Il codice contenuto in un indirizzo ("?invite=abc..."), oppure null se manca o non è valido. */
export function parseInviteCode(search: string): string | null {
  const value = new URLSearchParams(search).get(PARAM)?.trim().toLowerCase() ?? ''
  return INVITE_RE.test(value) ? value : null
}

/** Il link da mandare. */
export function inviteUrl(origin: string, code: string): string {
  return `${origin.replace(/\/+$/, '')}/?${PARAM}=${code}`
}

export function inviteMessage(name: string, url: string): string {
  return `${name} ti sfida su ${APP_NAME}! 💪 Allenamenti a corpo libero, classifica tra amici e dieta. Entra da qui e diventiamo amici: ${url}`
}

export const whatsappUrl = (text: string) => `https://wa.me/?text=${encodeURIComponent(text)}`

/** L'indirizzo senza il parametro dell'invito (per pulire la barra senza ricaricare). */
export function withoutInvite(href: string): string {
  const url = new URL(href)
  url.searchParams.delete(PARAM)
  return url.pathname + (url.search || '') + url.hash
}

export function rememberInvite(code: string, store: Store | null = defaultStore()) {
  try {
    store?.setItem(KEY, code)
  } catch {
    // modalità privata: l'invito vale solo finché la pagina resta aperta
  }
}

export function pendingInvite(store: Store | null = defaultStore()): string | null {
  try {
    const v = store?.getItem(KEY) ?? null
    return v && INVITE_RE.test(v) ? v : null
  } catch {
    return null
  }
}

export function clearInvite(store: Store | null = defaultStore()) {
  try {
    store?.removeItem(KEY)
  } catch {
    // niente da fare
  }
}

/**
 * Da chiamare all'avvio: se l'indirizzo contiene un invito lo ricorda (resta anche durante registrazione e accesso)
 * e toglie il parametro dalla barra. Restituisce il codice trovato.
 */
export function captureInviteFromUrl(win: Pick<Window, 'location' | 'history'> = window, store: Store | null = defaultStore()): string | null {
  const code = parseInviteCode(win.location.search)
  if (!code) return null
  rememberInvite(code, store)
  try {
    win.history.replaceState(null, '', withoutInvite(win.location.href))
  } catch {
    // pazienza: il parametro resta visibile
  }
  return code
}
