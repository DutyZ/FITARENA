import ExerciseSelector from '../components/ExerciseSelector.tsx'
import PoseCamera from '../components/PoseCamera.tsx'
import type { ExerciseId } from '../exercises/index.ts'

/** L'esercizio scelto vive in App: la scheda del Piano può aprire direttamente quello del giorno. */
export default function Allenamento({ exercise, onExerciseChange }: { exercise: ExerciseId; onExerciseChange: (e: ExerciseId) => void }) {
  return (
    <section className="screen">
      <h1 className="screen__title">Allenamento</h1>
      <ExerciseSelector value={exercise} onChange={onExerciseChange} />
      {/* key: cambiando esercizio la telecamera si spegne e si mostrano le istruzioni del nuovo */}
      <PoseCamera key={exercise} exerciseId={exercise} />
    </section>
  )
}
