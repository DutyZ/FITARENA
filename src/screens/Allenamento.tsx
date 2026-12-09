import { useState } from 'react'
import ExerciseSelector from '../components/ExerciseSelector.tsx'
import PoseCamera from '../components/PoseCamera.tsx'
import type { ExerciseId } from '../exercises/index.ts'

export default function Allenamento() {
  const [exercise, setExercise] = useState<ExerciseId>('pushup')

  return (
    <section className="screen">
      <h1 className="screen__title">Allenamento</h1>
      <ExerciseSelector value={exercise} onChange={setExercise} />
      {/* key: cambiando esercizio la telecamera si spegne e si mostrano le istruzioni del nuovo */}
      <PoseCamera key={exercise} exerciseId={exercise} />
    </section>
  )
}
