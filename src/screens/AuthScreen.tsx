import { useState, type FormEvent } from 'react'
import { useAuth } from '../auth/context.ts'
import { AuthFormError } from '../auth/validation.ts'
import Logo from '../components/Logo.tsx'

/** Accesso e registrazione. Mostrata a chi non ha ancora fatto il login. */
export default function AuthScreen() {
  const { signIn, signUp } = useAuth()
  const [mode, setMode] = useState<'login' | 'signup'>('login')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [username, setUsername] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [confirmSent, setConfirmSent] = useState(false)

  const switchMode = (next: 'login' | 'signup') => {
    setMode(next)
    setError(null)
    setConfirmSent(false)
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    if (busy) return
    setBusy(true)
    setError(null)
    try {
      if (mode === 'login') {
        await signIn(email, password)
      } else {
        const { needsConfirmation } = await signUp({ email, password, username })
        if (needsConfirmation) setConfirmSent(true)
      }
    } catch (err) {
      setError(err instanceof AuthFormError ? err.message : 'Operazione non riuscita. Riprova.')
    } finally {
      setBusy(false)
    }
  }

  if (confirmSent) {
    return (
      <main className="auth">
        <h1 className="auth__logo">
          <Logo size={52} />
        </h1>
        <div className="notice notice--ok" role="status">
          <strong>Controlla la tua email</strong>
          <p>
            Ti abbiamo scritto a <b>{email.trim()}</b>: clicca il link per confermare l’account, poi torna qui e accedi.
          </p>
        </div>
        <button type="button" className="btn" onClick={() => switchMode('login')}>
          Vai all’accesso
        </button>
      </main>
    )
  }

  return (
    <main className="auth">
      <h1 className="auth__logo">
          <Logo size={52} />
        </h1>
      <p className="auth__tagline">Allenati a corpo libero con i tuoi amici. Conta solo le ripetizioni fatte bene.</p>

      <div className="seg" role="tablist" aria-label="Accesso o registrazione">
        <button type="button" role="tab" aria-selected={mode === 'login'} className={'seg__item' + (mode === 'login' ? ' seg__item--active' : '')} onClick={() => switchMode('login')}>
          Accedi
        </button>
        <button type="button" role="tab" aria-selected={mode === 'signup'} className={'seg__item' + (mode === 'signup' ? ' seg__item--active' : '')} onClick={() => switchMode('signup')}>
          Registrati
        </button>
      </div>

      <form className="form" onSubmit={onSubmit} noValidate>
        {mode === 'signup' && (
          <label className="field">
            <span>Nome utente</span>
            <input
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              autoComplete="username"
              autoCapitalize="none"
              spellCheck={false}
              maxLength={20}
              placeholder="es. mario_88"
            />
            <small>È quello che i tuoi amici useranno per trovarti.</small>
          </label>
        )}
        <label className="field">
          <span>Email</span>
          <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" inputMode="email" autoCapitalize="none" />
        </label>
        <label className="field">
          <span>Password</span>
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
          />
        </label>

        {error && (
          <p className="form__error" role="alert">
            {error}
          </p>
        )}

        <button type="submit" className="btn" disabled={busy}>
          {busy ? 'Un attimo…' : mode === 'login' ? 'Accedi' : 'Crea account'}
        </button>
      </form>
    </main>
  )
}
