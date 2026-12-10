import { useCallback, useEffect, useRef, useState } from 'react'
import { useAuth } from '../auth/context.ts'
import { acceptInvite, GameApiError } from '../game/api.ts'
import { clearInvite, pendingInvite } from '../game/invite.ts'

/** Dopo l'accesso: se si è arrivati da un link d'invito, si diventa amici e lo si annuncia. */
export default function InviteAccept({ onFriendAdded }: { onFriendAdded?: () => void }) {
  const { user } = useAuth()
  const [text, setText] = useState<string | null>(null)
  const running = useRef(false)

  const run = useCallback(async () => {
    const code = pendingInvite()
    if (!user || !code || running.current) return
    running.current = true
    try {
      const r = await acceptInvite(code)
      clearInvite()
      if (r.result === 'accepted') {
        setText(`Ora tu e ${r.display_name ?? 'il tuo amico'} siete amici! 🎉 Trovi la classifica in Classifica.`)
        onFriendAdded?.()
      } else if (r.result === 'already_friends') setText(`Tu e ${r.display_name ?? 'questa persona'} siete già amici.`)
      else if (r.result === 'self') setText('Questo è il tuo stesso link: mandalo a un amico!')
      else setText('Il link d’invito non è valido o è stato cambiato: chiedi all’amico di mandartene uno nuovo.')
    } catch (e) {
      // senza rete (o errore temporaneo) l'invito resta in sospeso e si riprova al prossimo avvio
      if (e instanceof GameApiError && e.code !== 'network' && e.code !== 'unknown') {
        clearInvite()
        setText(e.message)
      }
    } finally {
      running.current = false
    }
  }, [user, onFriendAdded])

  useEffect(() => {
    const first = window.setTimeout(() => void run(), 0)
    return () => window.clearTimeout(first)
  }, [run])

  if (!text) return null
  return (
    <div className="syncbar" role="status">
      <span>{text}</span>
      <button type="button" className="btn btn--ghost btn--small" onClick={() => setText(null)}>
        Ok
      </button>
    </div>
  )
}
