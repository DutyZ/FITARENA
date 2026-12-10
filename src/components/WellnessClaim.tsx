import { useCallback, useEffect, useRef, useState } from 'react'
import { useAuth } from '../auth/context.ts'
import { claimWellness } from '../game/api.ts'
import { awardsText } from '../game/wellness.ts'

/** All'apertura (e quando si torna all'app) ritira i punti costanza maturati e li annuncia. */
export default function WellnessClaim() {
  const { user } = useAuth()
  const [text, setText] = useState<string | null>(null)
  const running = useRef(false)

  const claim = useCallback(async () => {
    if (!user || running.current) return
    running.current = true
    try {
      const r = await claimWellness()
      if (r.total > 0) setText(awardsText(r.awarded))
    } catch {
      // nessun profilo del corpo o database non aggiornato: niente da annunciare
    } finally {
      running.current = false
    }
  }, [user])

  useEffect(() => {
    const first = window.setTimeout(() => void claim(), 0)
    const onVisible = () => document.visibilityState === 'visible' && void claim()
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      window.clearTimeout(first)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [claim])

  if (!text) return null
  return (
    <div className="syncbar" role="status">
      <span>🏅 {text}</span>
      <button type="button" className="btn btn--ghost btn--small" onClick={() => setText(null)}>
        Ok
      </button>
    </div>
  )
}
