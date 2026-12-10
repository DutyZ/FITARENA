/** Regole identiche a quelle del database (tabella profiles): 3-20 caratteri tra lettere, numeri e _ */
export const USERNAME_RE = /^[A-Za-z0-9_]{3,20}$/
export const MIN_PASSWORD_LENGTH = 6
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/

export interface SignUpFields {
  email: string
  password: string
  username: string
}

/** Messaggio d'errore per il primo campo sbagliato, oppure null se tutto va bene. */
export function validateSignUp(f: SignUpFields): string | null {
  const username = f.username.trim()
  if (!USERNAME_RE.test(username)) return 'Il nome utente deve avere 3-20 caratteri: solo lettere, numeri e _ (senza spazi).'
  if (!EMAIL_RE.test(f.email.trim())) return 'Inserisci un indirizzo email valido.'
  if (f.password.length < MIN_PASSWORD_LENGTH) return `La password deve avere almeno ${MIN_PASSWORD_LENGTH} caratteri.`
  return null
}

/** Controlla un indirizzo email (per "password dimenticata"). */
export function validateEmail(email: string): string | null {
  return EMAIL_RE.test(email.trim()) ? null : 'Inserisci un indirizzo email valido.'
}

/** Nuova password + ripetizione. */
export function validateNewPassword(password: string, confirm: string): string | null {
  if (password.length < MIN_PASSWORD_LENGTH) return `La password deve avere almeno ${MIN_PASSWORD_LENGTH} caratteri.`
  if (password !== confirm) return 'Le due password non coincidono.'
  return null
}

export function validateSignIn(f: Pick<SignUpFields, 'email' | 'password'>): string | null {
  if (!EMAIL_RE.test(f.email.trim())) return 'Inserisci un indirizzo email valido.'
  if (!f.password) return 'Inserisci la password.'
  return null
}

/** Traduce gli errori di Supabase Auth in messaggi comprensibili. */
export function describeAuthError(message: string): string {
  const m = message.toLowerCase()
  if (m.includes('invalid login credentials')) return 'Email o password non corrette.'
  if (m.includes('already registered') || m.includes('already been registered')) return 'Esiste già un account con questa email.'
  if (m.includes('email not confirmed')) return 'Prima conferma la tua email: ti abbiamo scritto un link.'
  if (m.includes('different from the old') || m.includes('same password')) return 'La nuova password deve essere diversa da quella attuale.'
  if (m.includes('session') || m.includes('expired') || m.includes('not authenticated')) return 'Il link è scaduto: richiedine uno nuovo.'
  if (m.includes('rate limit') || m.includes('too many')) return 'Troppi tentativi: riprova tra qualche minuto.'
  if (m.includes('password') && m.includes('characters')) return `La password deve avere almeno ${MIN_PASSWORD_LENGTH} caratteri.`
  if (m.includes('database error')) return 'Il nome utente non è valido oppure è già in uso.'
  if (m.includes('fetch') || m.includes('network')) return 'Connessione assente: riprova.'
  return 'Operazione non riuscita. Riprova.'
}

/** Errore con un messaggio già pronto da mostrare nel form. */
export class AuthFormError extends Error {}
