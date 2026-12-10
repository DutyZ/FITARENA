import { useState, type FormEvent } from 'react'
import { useAuth } from '../auth/context.ts'
import { AuthFormError } from '../auth/validation.ts'
import InviteBanner from '../components/InviteBanner.tsx'
import Logo from '../components/Logo.tsx'
import LegalLinks from '../components/LegalLinks.tsx'
import { IS_PUBLIC } from '../edition.ts'

/** Accesso e registrazione. Mostrata a chi non ha ancora fatto il login. */
export default function AuthScreen() {
  const { signIn, signUp, requestPasswordReset } = useAuth()
  const [mode, setMode] = useState<'login' | 'signup' | 'forgot'>('login')
  const [resetSent, setResetSent] = useState(false)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [username, setUsername] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [confirmSent, setConfirmSent] = useState(false)
  // solo edizione pubblica: consenso esplicito ai dati di salute (peso, calorie, allenamenti)
  const [consent, setConsent] = useState(false)

  const switchMode = (next: 'login' | 'signup' | 'forgot') => {
    setMode(next)
    setError(null)
    setConfirmSent(false)
    setResetSent(false)
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    if (busy) return
    setBusy(true)
    setError(null)
    try {
      if (mode === 'forgot') {
        await requestPasswordReset(email)
        setResetSent(true)
      } else if (mode === 'login') {
        await signIn(email, password)
      } else {
        if (IS_PUBLIC && !consent) throw new AuthFormError('Per creare l’account devi accettare Privacy e Termini.')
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

  if (mode === 'forgot') {
    return (
      <main className="auth">
        <h1 className="auth__logo">
          <Logo size={52} />
        </h1>
        <p className="auth__tagline">Scrivi l’email con cui ti sei registrato: ti mandiamo un link per scegliere una nuova password.</p>
        {resetSent ? (
          <div className="notice notice--ok" role="status">
            <strong>Controlla la tua email</strong>
            <p>
              Se esiste un account con <b>{email.trim()}</b>, ti abbiamo scritto un link. Aprilo da questo telefono (guarda anche in spam).
            </p>
          </div>
        ) : (
          <form className="form" onSubmit={onSubmit} noValidate>
            <label className="field">
              <span>Email</span>
              <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" inputMode="email" autoCapitalize="none" />
            </label>
            {error && (
              <p className="form__error" role="alert">
                {error}
              </p>
            )}
            <button type="submit" className="btn" disabled={busy}>
              {busy ? 'Un attimo…' : 'Mandami il link'}
            </button>
          </form>
        )}
        <button type="button" className="btn btn--ghost" onClick={() => switchMode('login')}>
          Torna all’accesso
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
      <InviteBanner />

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

        {IS_PUBLIC && mode === 'signup' && (
          <label className="field field--check">
            <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
            <span>
              Ho letto la <a href="/privacy.html" target="_blank" rel="noopener noreferrer">Privacy</a> e i <a href="/terms.html" target="_blank" rel="noopener noreferrer">Termini</a> e acconsento al trattamento dei miei dati di salute (peso, calorie, allenamenti) per far funzionare l’app.
            </span>
          </label>
        )}

        {error && (
          <p className="form__error" role="alert">
            {error}
          </p>
        )}

        <button type="submit" className="btn" disabled={busy}>
          {busy ? 'Un attimo…' : mode === 'login' ? 'Accedi' : 'Crea account'}
        </button>
        {mode === 'login' && (
          <button type="button" className="btn btn--ghost btn--small" onClick={() => switchMode('forgot')}>
            Password dimenticata?
          </button>
        )}
      </form>
      <LegalLinks />
    </main>
  )
}
