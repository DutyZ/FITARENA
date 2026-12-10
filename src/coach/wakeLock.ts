import { useEffect } from 'react'

interface WakeLockSentinelLike {
  release: () => Promise<void>
}
type WakeLockNavigator = Navigator & { wakeLock?: { request: (type: 'screen') => Promise<WakeLockSentinelLike> } }

/** Tiene lo schermo acceso finché `active` è vero (altrimenti il telefono si blocca e la voce si ferma). */
export function useWakeLock(active: boolean) {
  useEffect(() => {
    if (!active) return
    const nav = navigator as WakeLockNavigator
    if (!nav.wakeLock) return
    let sentinel: WakeLockSentinelLike | null = null
    let cancelled = false
    const acquire = () => {
      nav.wakeLock?.request('screen').then(
        (s) => {
          if (cancelled) void s.release().catch(() => undefined)
          else sentinel = s
        },
        () => undefined, // risparmio energetico o permesso negato: pazienza
      )
    }
    acquire()
    // il blocco si perde quando si cambia scheda: lo riprendo al ritorno
    const onVisible = () => {
      if (document.visibilityState === 'visible') acquire()
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      cancelled = true
      document.removeEventListener('visibilitychange', onVisible)
      void sentinel?.release().catch(() => undefined)
    }
  }, [active])
}
