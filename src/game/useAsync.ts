import { useCallback, useEffect, useRef, useState } from 'react'

export interface AsyncState<T> {
  data: T | null
  error: string | null
  loading: boolean
  /** Rilancia la richiesta (senza svuotare i dati già mostrati). */
  reload: () => void
}

interface Settled<T> {
  /** A quale richiesta si riferisce questo risultato */
  id: string
  data: T | null
  error: string | null
}

/** Carica dei dati all'apertura della schermata e ogni volta che cambiano `deps`. */
export function useAsync<T>(load: () => Promise<T>, deps: readonly unknown[]): AsyncState<T> {
  const [tick, setTick] = useState(0)
  const [settled, setSettled] = useState<Settled<T>>({ id: '', data: null, error: null })
  const requestId = `${JSON.stringify(deps)}#${tick}`

  // la funzione più recente, senza doverla mettere tra le dipendenze dell'effetto
  const loadRef = useRef(load)
  useEffect(() => {
    loadRef.current = load
  })

  useEffect(() => {
    let cancelled = false
    loadRef
      .current()
      .then((data) => {
        if (!cancelled) setSettled({ id: requestId, data, error: null })
      })
      .catch((e: unknown) => {
        if (!cancelled) setSettled((prev) => ({ id: requestId, data: prev.data, error: e instanceof Error ? e.message : 'Errore sconosciuto' }))
      })
    return () => {
      cancelled = true
    }
  }, [requestId])

  const reload = useCallback(() => setTick((t) => t + 1), [])
  return { data: settled.data, error: settled.error, loading: settled.id !== requestId, reload }
}
