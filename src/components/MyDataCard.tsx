import { useState, type FormEvent } from 'react'
import { useAuth } from '../auth/context.ts'
import { deleteMyAccount, exportMyData, GameApiError } from '../game/api.ts'

/** Scarica una copia dei dati come file. */
function downloadJson(filename: string, data: unknown) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }))
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.append(a)
  a.click()
  a.remove()
  URL.revokeObjectURL(url)
}

/** "I miei dati": scaricarli e, se si vuole, cancellare l'account. */
export default function MyDataCard({ username }: { username: string }) {
  const { signOut } = useAuth()
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<{ text: string; ok: boolean } | null>(null)
  const [confirming, setConfirming] = useState(false)
  const [typed, setTyped] = useState('')

  async function download() {
    if (busy) return
    setBusy(true)
    setMsg(null)
    try {
      downloadJson(`fitarena-${username}-${new Date().toISOString().slice(0, 10)}.json`, await exportMyData())
      setMsg({ text: 'Fatto: il file è stato scaricato.', ok: true })
    } catch (err) {
      setMsg({ text: err instanceof GameApiError ? err.message : 'Non sono riuscito a scaricare i dati.', ok: false })
    } finally {
      setBusy(false)
    }
  }

  async function remove(e: FormEvent) {
    e.preventDefault()
    if (busy) return
    setBusy(true)
    setMsg(null)
    try {
      await deleteMyAccount(typed)
      await signOut()
    } catch (err) {
      setMsg({ text: err instanceof GameApiError ? err.message : 'Non sono riuscito a cancellare l’account.', ok: false })
      setBusy(false)
    }
  }

  return (
    <section className="card" aria-label="I miei dati">
      <h3>I miei dati</h3>
      <p className="muted">Allenamenti, peso, pasti e amici sono tuoi: puoi scaricarli o cancellarli quando vuoi.</p>
      <div className="btn-row btn-row--even">
        <button type="button" className="btn btn--ghost" disabled={busy} onClick={() => void download()}>
          Scarica i miei dati
        </button>
        {!confirming && (
          <button type="button" className="btn btn--ghost danger" onClick={() => setConfirming(true)}>
            Cancella account
          </button>
        )}
      </div>
      {confirming && (
        <form className="form danger-zone" onSubmit={remove}>
          <p>
            <strong>Attenzione:</strong> vengono cancellati per sempre l’account e tutti i dati (allenamenti, punti, peso, pasti, amicizie, sfide). Non si può annullare. Per confermare scrivi il tuo nome utente: <b>{username}</b>.
          </p>
          <input value={typed} onChange={(e) => setTyped(e.target.value)} autoCapitalize="none" autoComplete="off" spellCheck={false} aria-label="Scrivi il tuo nome utente per confermare" />
          <div className="btn-row btn-row--even">
            <button type="submit" className="btn danger" disabled={busy || typed.trim().toLowerCase() !== username.toLowerCase()}>
              {busy ? 'Cancello…' : 'Cancella tutto'}
            </button>
            <button type="button" className="btn btn--ghost" onClick={() => { setConfirming(false); setTyped('') }}>
              Annulla
            </button>
          </div>
        </form>
      )}
      {msg && (
        <p className={msg.ok ? 'form__ok' : 'form__error'} role={msg.ok ? 'status' : 'alert'}>
          {msg.text}
        </p>
      )}
    </section>
  )
}
