import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import type { User } from '@supabase/supabase-js'
import { isUsernameAvailable } from '../game/api.ts'
import { isSupabaseConfigured, supabase } from '../lib/supabase.ts'
import { AuthContext, type AuthStatus } from './context.ts'
import { AuthFormError, describeAuthError, validateSignIn, validateSignUp, type SignUpFields } from './validation.ts'

export function AuthProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<AuthStatus>(isSupabaseConfigured ? 'loading' : 'unconfigured')
  const [user, setUser] = useState<User | null>(null)

  useEffect(() => {
    if (!supabase) return
    let active = true
    supabase.auth.getSession().then(({ data }) => {
      if (!active) return
      setUser(data.session?.user ?? null)
      setStatus(data.session ? 'signed-in' : 'signed-out')
    })
    const { data: sub } = supabase.auth.onAuthStateChange((_event, session) => {
      setUser(session?.user ?? null)
      setStatus(session ? 'signed-in' : 'signed-out')
    })
    return () => {
      active = false
      sub.subscription.unsubscribe()
    }
  }, [])

  const signIn = useCallback(async (email: string, password: string) => {
    const problem = validateSignIn({ email, password })
    if (problem) throw new AuthFormError(problem)
    if (!supabase) throw new AuthFormError('Supabase non è configurato.')
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password })
    if (error) throw new AuthFormError(describeAuthError(error.message))
  }, [])

  const signUp = useCallback(async (fields: SignUpFields) => {
    const problem = validateSignUp(fields)
    if (problem) throw new AuthFormError(problem)
    if (!supabase) throw new AuthFormError('Supabase non è configurato.')
    const username = fields.username.trim()
    try {
      if (!(await isUsernameAvailable(username))) throw new AuthFormError('Questo nome utente è già in uso: scegline un altro.')
    } catch (e) {
      if (e instanceof AuthFormError) throw e
      throw new AuthFormError('Impossibile controllare il nome utente: controlla la connessione e che lo schema SQL sia stato eseguito.')
    }
    const { data, error } = await supabase.auth.signUp({
      email: fields.email.trim(),
      password: fields.password,
      options: { data: { username } },
    })
    if (error) throw new AuthFormError(describeAuthError(error.message))
    return { needsConfirmation: !data.session }
  }, [])

  const signOut = useCallback(async () => {
    await supabase?.auth.signOut()
  }, [])

  const value = useMemo(() => ({ status, user, signIn, signUp, signOut }), [status, user, signIn, signUp, signOut])
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
