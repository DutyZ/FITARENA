import { EXERCISE_LIST, type ExerciseId } from '../exercises/index.ts'

type Props = { value: ExerciseId; onChange: (id: ExerciseId) => void }

export default function ExerciseSelector({ value, onChange }: Props) {
  return (
    <div className="picker" role="radiogroup" aria-label="Esercizio">
      {EXERCISE_LIST.map((ex) => (
        <button
          key={ex.id}
          type="button"
          role="radio"
          aria-checked={ex.id === value}
          className={'picker__item' + (ex.id === value ? ' picker__item--active' : '')}
          onClick={() => onChange(ex.id)}
        >
          {ex.label}
        </button>
      ))}
    </div>
  )
}
