import { useState } from 'react'
import ExerciseSelector from '../components/ExerciseSelector.tsx'
import GuidedWorkout from '../components/GuidedWorkout.tsx'
import ManualTracker from '../components/ManualTracker.tsx'
import PoseCamera from '../components/PoseCamera.tsx'
import type { ExerciseId } from '../exercises/index.ts'
import { loadTrackMode, saveTrackMode, type TrackMode } from '../game/manual.ts'

const MODES: { id: TrackMode; label: string }[] = [
  { id: 'camera', label: 'Con telecamera' },
  { id: 'manual', label: 'Senza telecamera' },
  { id: 'guided', label: 'Con coach' },
]

/** L'esercizio scelto vive in App: la scheda del Piano può aprire direttamente quello del giorno. */
export default function Allenamento({ exercise, onExerciseChange }: { exercise: ExerciseId; onExerciseChange: (e: ExerciseId) => void }) {
  const [mode, setMode] = useState<TrackMode>(() => loadTrackMode())

  return (
    <section className="screen">
      <h1 className="screen__title">Allenamento</h1>
      {mode !== 'guided' && <ExerciseSelector value={exercise} onChange={onExerciseChange} />}
      <div className="seg seg--small" role="radiogroup" aria-label="Come ti alleni" style={{ marginTop: 12 }}>
        {MODES.map((m) => (
          <button
            key={m.id}
            type="button"
            role="radio"
            aria-checked={mode === m.id}
            className={'seg__item' + (mode === m.id ? ' seg__item--active' : '')}
            onClick={() => {
              setMode(m.id)
              saveTrackMode(m.id)
            }}
          >
            {m.label}
          </button>
        ))}
      </div>
      {/* key: cambiando esercizio o modo la telecamera si spegne / il contatore riparte da zero */}
      {mode === 'camera' && <PoseCamera key={exercise} exerciseId={exercise} />}
      {mode === 'manual' && <ManualTracker key={exercise} exerciseId={exercise} />}
      {mode === 'guided' && <GuidedWorkout />}
    </section>
  )
}
