import { useState } from 'react'
import { APP_NAME } from '../edition.ts'
import { GameApiError, getMyInviteCode, regenerateInviteCode } from '../game/api.ts'
import { inviteMessage, inviteUrl, whatsappUrl } from '../game/invite.ts'
import { useAsync } from '../game/useAsync.ts'
import Loadable from './Loadable.tsx'

/** "Invita con un link": si manda su WhatsApp; chi lo apre e accede diventa amico automaticamente. */
export default function InviteCard({ displayName }: { displayName: string }) {
  const [version, setVersion] = useState(0)
  const code = useAsync(getMyInviteCode, [version])
  const [msg, setMsg] = useState<{ text: string; ok: boolean } | null>(null)
  const [busy, setBusy] = useState(false)

  const link = code.data ? inviteUrl(window.location.origin, code.data) : ''
  const text = inviteMessage(displayName, link)

  async function share() {
    setMsg(null)
    try {
      if (navigator.share) {
        await navigator.share({ title: APP_NAME, text: inviteMessage(displayName, ''), url: link })
        return
      }
      await navigator.clipboard.writeText(text)
      setMsg({ text: 'Link copiato: incollalo dove vuoi.', ok: true })
    } catch (e) {
      // chiudere il foglio di condivisione non è un errore
      if (!(e instanceof DOMException && e.name === 'AbortError')) setMsg({ text: 'Non sono riuscito a condividere: copia il link a mano.', ok: false })
    }
  }

  async function copy() {
    setMsg(null)
    try {
      await navigator.clipboard.writeText(link)
      setMsg({ text: 'Link copiato!', ok: true })
    } catch {
      setMsg({ text: 'Non sono riuscito a copiare: tieni premuto il link e copialo.', ok: false })
    }
  }

  async function renew() {
    if (busy || !window.confirm('Il link di prima smetterà di funzionare (chi è già tuo amico resta tale). Vuoi crearne uno nuovo?')) return
    setBusy(true)
    setMsg(null)
    try {
      await regenerateInviteCode()
      setVersion((n) => n + 1)
      setMsg({ text: 'Nuovo link creato.', ok: true })
    } catch (e) {
      setMsg({ text: e instanceof GameApiError ? e.message : 'Non sono riuscito a cambiare il link.', ok: false })
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="card invite" aria-label="Invita con un link">
      <h3>Invita gli amici con un link</h3>
      <p className="muted">Mandalo su WhatsApp: chi lo apre e accede (o si registra) diventa subito tuo amico, senza cercare il nome utente.</p>
      <Loadable state={code}>
        {() => (
          <>
            <input className="invite__link" value={link} readOnly aria-label="Il tuo link d'invito" onFocus={(e) => e.currentTarget.select()} />
            <div className="btn-row btn-row--even">
              <a className="btn" href={whatsappUrl(text)} target="_blank" rel="noopener noreferrer">
                WhatsApp
              </a>
              <button type="button" className="btn btn--ghost" onClick={() => void share()}>
                Condividi
              </button>
            </div>
            <div className="invite__small">
              <button type="button" className="btn btn--ghost btn--small" onClick={() => void copy()}>
                Copia il link
              </button>
              <button type="button" className="btn btn--ghost btn--small" disabled={busy} onClick={() => void renew()}>
                Crea un nuovo link
              </button>
            </div>
          </>
        )}
      </Loadable>
      {msg && (
        <p className={msg.ok ? 'form__ok' : 'form__error'} role={msg.ok ? 'status' : 'alert'}>
          {msg.text}
        </p>
      )}
    </section>
  )
}
