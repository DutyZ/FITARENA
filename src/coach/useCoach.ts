import { useCallback, useEffect, useRef, useState } from 'react'
import { say, stopSpeaking } from '../pose/speech.ts'
import { cuesBetween, FINISH_SAY, nextSegmentStart, type Timeline } from './plan.ts'

/** Ogni quanto si controlla il tempo (ms). */
const TICK_MS = 100
/** Se la pagina è rimasta ferma più di così (schermo bloccato), le frasi perse non si ripetono tutte insieme. */
const MAX_GAP_SEC = 2.5

export interface CoachState {
  /** Secondi trascorsi dall'inizio dell'allenamento (senza le pause). */
  t: number
  paused: boolean
  finished: boolean
  pause: () => void
  resume: () => void
  /** Salta al tratto dopo ("Sono pronto", "Salta pausa"). */
  skip: () => void
  /** Chiude l'allenamento qui, tenendo quello che hai fatto. */
  stop: () => void
}

/**
 * Fa scorrere la linea del tempo e dice le frasi al momento giusto. Il tempo si misura con l'orologio (non contando
 * i "tic"), quindi resta giusto anche se il telefono rallenta la pagina.
 */
export function useCoach(timeline: Timeline): CoachState {
  const [t, setT] = useState(0)
  const [paused, setPaused] = useState(false)
  const [finished, setFinished] = useState(false)
  const tRef = useRef(0)
  const wallRef = useRef(0)
  const doneRef = useRef(false)

  const finish = useCallback((speak: boolean) => {
    if (doneRef.current) return
    doneRef.current = true
    setFinished(true)
    if (speak) say(FINISH_SAY)
    else stopSpeaking()
  }, [])

  useEffect(() => {
    if (paused || finished) return
    wallRef.current = Date.now()
    const timer = window.setInterval(() => {
      const now = Date.now()
      const dt = (now - wallRef.current) / 1000
      wallRef.current = now
      const from = tRef.current
      const to = from + dt
      const gap = dt > MAX_GAP_SEC
      const lines = cuesBetween(timeline, gap ? Math.max(from, to - 0.3) : from, Math.min(to, timeline.total))
      if (lines.length > 0) say(lines.join(' '))
      tRef.current = Math.min(to, timeline.total)
      setT(tRef.current)
      if (to >= timeline.total) finish(true)
    }, TICK_MS)
    return () => window.clearInterval(timer)
  }, [timeline, paused, finished, finish])

  // chi esce dalla schermata non vuole più sentire la voce
  useEffect(() => () => stopSpeaking(), [])

  const pause = useCallback(() => {
    setPaused(true)
    stopSpeaking()
  }, [])
  const resume = useCallback(() => setPaused(false), [])
  const skip = useCallback(() => {
    const to = nextSegmentStart(timeline, tRef.current)
    tRef.current = to
    setT(to)
    stopSpeaking()
    if (to >= timeline.total) finish(true)
  }, [timeline, finish])
  const stop = useCallback(() => finish(false), [finish])

  return { t, paused, finished, pause, resume, skip, stop }
}
