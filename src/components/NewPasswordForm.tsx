import { useState, type FormEvent } from 'react'
import { useAuth } from '../auth/context.ts'
import { AuthFormError } from '../auth/validation.ts'

/** Scegliere una nuova password: dopo il link "password dimenticata" oppure dal Profilo. */
export default function NewPasswordForm({ onDone, submitLabel = 'Salva la nuova password' }: { onDone?: () => void; submitLabel?: string }) {
  const { updatePassword } = useAuth()
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<{ text: string; ok: boolean } | null>(null)

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (busy) return
    setBusy(true)
    setMsg(null)
    try {
      await updatePassword(password, confirm)
      setPassword('')
      setConfirm('')
      setMsg({ text: 'Password cambiata.', ok: true })
      onDone?.()
    } catch (err) {
      setMsg({ text: err instanceof AuthFormError ? err.message : 'Non sono riuscito a cambiare la password. Riprova.', ok: false })
    } finally {
      setBusy(false)
    }
  }

  return (
    <form className="form" onSubmit={submit} noValidate>
      <label className="field">
        <span>Nuova password</span>
        <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" />
      </label>
      <label className="field">
        <span>Ripeti la password</span>
        <input type="password" value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="new-password" />
      </label>
      {msg && (
        <p className={msg.ok ? 'form__ok' : 'form__error'} role={msg.ok ? 'status' : 'alert'}>
          {msg.text}
        </p>
      )}
      <button type="submit" className="btn" disabled={busy || !password}>
        {busy ? 'Un attimo…' : submitLabel}
      </button>
    </form>
  )
}
