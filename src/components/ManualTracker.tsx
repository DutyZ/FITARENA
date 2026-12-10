import { useCallback, useEffect, useRef, useState } from 'react'
import type { ExerciseId, ExerciseState } from '../exercises/index.ts'
import { EXERCISES } from '../exercises/index.ts'
import { say, speechSupported, voiceEnabled } from '../pose/speech.ts'
import ExerciseDemo from './ExerciseDemo.tsx'
import SaveWorkout from './SaveWorkout.tsx'

const mmss = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`

/** Lo stato che il salvataggio si aspetta, costruito dai numeri inseriti a mano. */
function repsState(count: number): ExerciseState {
  return { kind: 'reps', phase: 'up', counts: { valid: count, rejected: 0, total: count }, lastRep: null, live: null }
}

function holdState(seconds: number): ExerciseState {
  return { kind: 'hold', phase: 'holding', seconds, lostSeconds: 0, faults: 0, fault: null, lastFault: null, live: null }
}

/**
 * Allenarsi senza telecamera: un contatore da toccare (ripetizioni) o un cronometro (plank).
 * L'app non può controllare le ripetizioni, quindi i punti sono ridotti (vedi SaveWorkout).
 */
export default function ManualTracker({ exerciseId }: { exerciseId: ExerciseId }) {
  const exercise = EXERCISES[exerciseId]
  const hold = exercise.kind === 'hold'
  return (
    <div className="manual">
      <ExerciseDemo exerciseId={exerciseId} title={exercise.label} />
      <p className="notice manual__note">
        <strong>Telecamera spenta.</strong> Fai l’esercizio dove vuoi e conta tu: {hold ? 'avvia il cronometro' : 'tocca il grande pulsante a ogni ripetizione'}. Non potendo controllarlo, i punti valgono meno e c’è un limite al giorno.
      </p>
      {hold ? <HoldStopwatch exerciseId={exerciseId} /> : <TapCounter exerciseId={exerciseId} />}
    </div>
  )
}

function TapCounter({ exerciseId }: { exerciseId: ExerciseId }) {
  const [count, setCount] = useState(0)
  const startedAt = useRef<number | null>(null)
  const [popKey, setPopKey] = useState(0)

  const add = (n: number) => {
    setCount((c) => {
      const next = Math.max(0, Math.min(500, c + n))
      if (n > 0 && next !== c) {
        startedAt.current ??= Date.now()
        navigator.vibrate?.(20)
        if (speechSupported() && voiceEnabled()) say(String(next))
      }
      return next
    })
    setPopKey((k) => k + 1)
  }

  const getDurationSec = useCallback(() => (startedAt.current === null ? 1 : Math.max(1, (Date.now() - startedAt.current) / 1000)), [])
  const reset = () => {
    setCount(0)
    startedAt.current = null
  }

  return (
    <>
      <button type="button" className="tap" onClick={() => add(1)} aria-label="Aggiungi una ripetizione">
        <span key={popKey} className="tap__count">
          {count}
        </span>
        <small>{count === 1 ? 'ripetizione' : 'ripetizioni'} · tocca per +1</small>
      </button>
      <div className="btn-row btn-row--even">
        <button type="button" className="btn btn--ghost" onClick={() => add(-1)} disabled={count === 0}>
          −1
        </button>
        <button type="button" className="btn btn--ghost" onClick={() => add(5)}>
          +5
        </button>
      </div>
      {count > 0 && (
        <button type="button" className="btn btn--ghost btn--small" onClick={reset}>
          Azzera
        </button>
      )}
      <SaveWorkout manual exerciseId={exerciseId} state={repsState(count)} getDurationSec={getDurationSec} onSaved={reset} />
    </>
  )
}

function HoldStopwatch({ exerciseId }: { exerciseId: ExerciseId }) {
  const [seconds, setSeconds] = useState(0)
  const [running, setRunning] = useState(false)
  const last = useRef(0)

  useEffect(() => {
    if (!running) return
    last.current = Date.now()
    const t = window.setInterval(() => {
      const now = Date.now()
      setSeconds((s) => s + (now - last.current) / 1000)
      last.current = now
    }, 200)
    return () => window.clearInterval(t)
  }, [running])

  const reset = () => {
    setRunning(false)
    setSeconds(0)
  }

  return (
    <>
      <div className={'tap tap--time' + (running ? ' tap--running' : '')} role="timer" aria-live="off">
        <span className="tap__count">{mmss(seconds)}</span>
        <small>{running ? 'in corso…' : seconds > 0 ? 'in pausa' : 'pronto'}</small>
      </div>
      <div className="btn-row btn-row--even">
        <button type="button" className="btn" onClick={() => setRunning((r) => !r)}>
          {running ? 'Stop' : seconds > 0 ? 'Riprendi' : 'Avvia'}
        </button>
        <button type="button" className="btn btn--ghost" onClick={reset} disabled={seconds === 0 && !running}>
          Azzera
        </button>
      </div>
      <SaveWorkout manual exerciseId={exerciseId} state={holdState(Math.floor(seconds))} getDurationSec={() => seconds} onSaved={reset} />
    </>
  )
}
