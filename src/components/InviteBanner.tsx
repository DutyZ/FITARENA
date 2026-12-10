import { useEffect, useState } from 'react'
import { APP_NAME } from '../edition.ts'
import { previewInvite } from '../game/api.ts'
import { pendingInvite } from '../game/invite.ts'

/** Nella pagina di accesso: "Marco ti ha invitato su FitArena". Compare solo se si è arrivati da un link d'invito. */
export default function InviteBanner() {
  const [name, setName] = useState<string | null>(null)

  useEffect(() => {
    const code = pendingInvite()
    if (!code) return
    let cancelled = false
    previewInvite(code)
      .then((n) => !cancelled && setName(n))
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [])

  if (!name) return null
  return (
    <div className="notice notice--ok" role="status">
      <strong>{name} ti ha invitato su {APP_NAME}! 💪</strong>
      <p>Accedi o crea il tuo account: appena entri, tu e {name} siete amici e vi sfidate in classifica.</p>
    </div>
  )
}
