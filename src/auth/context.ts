import { createContext, useContext } from 'react'
import type { User } from '@supabase/supabase-js'
import type { SignUpFields } from './validation.ts'

/** loading → controllo la sessione; unconfigured → manca il .env; signed-out / signed-in */
export type AuthStatus = 'loading' | 'unconfigured' | 'signed-out' | 'signed-in'

export interface AuthValue {
  status: AuthStatus
  user: User | null
  signIn: (email: string, password: string) => Promise<void>
  /** needsConfirmation = true se Supabase richiede di confermare l'email prima di entrare. */
  signUp: (fields: SignUpFields) => Promise<{ needsConfirmation: boolean }>
  signOut: () => Promise<void>
  /** true quando l'utente è arrivato dal link "password dimenticata": deve scegliere una nuova password. */
  recovering: boolean
  /** Invia l'email con il link per scegliere una nuova password. */
  requestPasswordReset: (email: string) => Promise<void>
  /** Cambia la password dell'utente collegato (anche dopo il link di recupero). */
  updatePassword: (password: string, confirm: string) => Promise<void>
}

export const AuthContext = createContext<AuthValue | null>(null)

export function useAuth(): AuthValue {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth va usato dentro <AuthProvider>')
  return ctx
}
