import { EXERCISES, type ExerciseId } from '../exercises/index.ts'
import ExerciseDemo from './ExerciseDemo.tsx'

/** Istruzioni brevi su dove mettere il telefono per l'esercizio scelto. */
export default function ExerciseGuide({ exerciseId }: { exerciseId: ExerciseId }) {
  const { label, guide } = EXERCISES[exerciseId]

  return (
    <section className="guide" aria-label={`Come posizionare il telefono: ${label}`}>
      <div className="guide__head">
        <h2>Dove mettere il telefono</h2>
        <span className="guide__view">{guide.view}</span>
      </div>

      <ExerciseDemo exerciseId={exerciseId} title={label} />

      <dl className="guide__rows">
        {guide.rows.map((row) => (
          <div key={row.label} className="guide__row">
            <dt>{row.label}</dt>
            <dd>{row.text}</dd>
          </div>
        ))}
      </dl>

      <ul className="guide__tips">
        {guide.tips.map((tip) => (
          <li key={tip}>{tip}</li>
        ))}
      </ul>
    </section>
  )
}
