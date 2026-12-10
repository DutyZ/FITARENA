import { useCallback, useEffect, useRef, useState } from 'react'
import { useAuth } from '../auth/context.ts'
import { GameApiError, submitWorkout } from '../game/api.ts'
import { flushQueue, isRetryableCode, readQueue } from '../game/offlineQueue.ts'

/** Evento lanciato quando la coda cambia (un allenamento salvato offline). */
export const QUEUE_CHANGED = 'fitarena:queue-changed'

/** Banner "allenamenti in attesa": li invia da solo quando torna la rete. */
export default function PendingSync() {
  const { user } = useAuth()
  const [pending, setPending] = useState(() => readQueue().length)
  const [note, setNote] = useState<string | null>(null)
  const running = useRef(false)

  const sync = useCallback(async () => {
    if (!user || running.current || readQueue().length === 0) return
    running.current = true
    try {
      const r = await flushQueue(
        (i) => submitWorkout(i.exercise, i.validReps, i.rejectedReps, i.seconds, i.clientId, i.manual === true),
        (e) => e instanceof GameApiError && isRetryableCode(e.code),
      )
      setPending(r.kept)
      if (r.sent > 0) setNote(r.sent === 1 ? 'Allenamento inviato: è in classifica!' : `${r.sent} allenamenti inviati: sono in classifica!`)
    } finally {
      running.current = false
    }
  }, [user])

  useEffect(() => {
    const refresh = () => {
      setPending(readQueue().length)
      void sync()
    }
    refresh()
    window.addEventListener('online', refresh)
    window.addEventListener(QUEUE_CHANGED, refresh)
    const timer = window.setInterval(refresh, 60_000)
    return () => {
      window.removeEventListener('online', refresh)
      window.removeEventListener(QUEUE_CHANGED, refresh)
      window.clearInterval(timer)
    }
  }, [sync])

  if (pending === 0 && !note) return null
  return (
    <div className={'syncbar' + (pending > 0 ? ' syncbar--wait' : '')} role="status">
      {pending > 0 ? (
        <>
          <span>
            {pending === 1 ? '1 allenamento in attesa' : `${pending} allenamenti in attesa`} di connessione: li invio appena torna la rete.
          </span>
          <button type="button" className="btn btn--small" onClick={() => void sync()}>
            Invia ora
          </button>
        </>
      ) : (
        <>
          <span>{note}</span>
          <button type="button" className="btn btn--ghost btn--small" onClick={() => setNote(null)}>
            Ok
          </button>
        </>
      )}
    </div>
  )
}
