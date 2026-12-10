import { useEffect, useMemo, useState } from 'react'
import { useAuth } from '../auth/context.ts'
import BodyForm from '../components/BodyForm.tsx'
import DietView from '../components/DietView.tsx'
import Loadable from '../components/Loadable.tsx'
import MealsView from '../components/MealsView.tsx'
import NeedsAccount from '../components/NeedsAccount.tsx'
import NutritionView from '../components/NutritionView.tsx'
import WorkoutPlanView from '../components/WorkoutPlanView.tsx'
import type { ExerciseId } from '../exercises/index.ts'
import { useAsync } from '../game/useAsync.ts'
import { fetchBody, setDailyKcalTarget, type SavedBody } from '../plan/api.ts'
import { computeNutrition } from '../plan/body.ts'

type View = 'scheda' | 'calorie' | 'dieta' | 'pasti'

const VIEWS: { id: View; label: string }[] = [
  { id: 'scheda', label: 'Scheda' },
  { id: 'calorie', label: 'Calorie' },
  { id: 'dieta', label: 'Dieta' },
  { id: 'pasti', label: 'Pasti' },
]

export default function Piano({ onStart }: { onStart: (exercise: ExerciseId) => void }) {
  const { user } = useAuth()
  if (!user) return <NeedsAccount title="Piano" />
  return <PianoContent userId={user.id} onStart={onStart} />
}

function PianoContent({ userId, onStart }: { userId: string; onStart: (exercise: ExerciseId) => void }) {
  const state = useAsync(fetchBody, [userId])
  const saved = state.data?.body
  // Le calorie del piano cambiano con il peso: le tengo allineate sul server (servono ai punti "calorie giuste")
  useEffect(() => {
    if (!saved) return
    const kcal = computeNutrition(saved.profile).dailyKcal
    if (kcal !== saved.dailyKcalTarget) void setDailyKcalTarget(kcal).catch(() => {})
  }, [saved])
  const [view, setView] = useState<View>('scheda')
  const [editing, setEditing] = useState(false)

  return (
    <section className="screen">
      <h1 className="screen__title">Piano</h1>
      <Loadable state={state}>
        {({ body }) =>
          body === null || editing ? (
            <div className="stack">
              <BodyForm
                initial={body?.profile ?? null}
                onSaved={() => {
                  setEditing(false)
                  state.reload()
                }}
                onCancel={body ? () => setEditing(false) : undefined}
              />
            </div>
          ) : (
            <PlanTabs body={body} view={view} onView={setView} onEdit={() => setEditing(true)} onStart={onStart} onChanged={state.reload} />
          )
        }
      </Loadable>
    </section>
  )
}

function PlanTabs({
  body,
  view,
  onView,
  onEdit,
  onStart,
  onChanged,
}: {
  body: SavedBody
  view: View
  onView: (v: View) => void
  onEdit: () => void
  onStart: (exercise: ExerciseId) => void
  onChanged: () => void
}) {
  const target = useMemo(() => computeNutrition(body.profile).dailyKcal, [body.profile])

  return (
    <div className="stack">
      <div className="seg" role="tablist" aria-label="Sezioni del piano">
        {VIEWS.map((v) => (
          <button key={v.id} type="button" role="tab" aria-selected={view === v.id} className={'seg__item' + (view === v.id ? ' seg__item--active' : '')} onClick={() => onView(v.id)}>
            {v.label}
          </button>
        ))}
      </div>

      {view === 'scheda' && <WorkoutPlanView body={body} onStart={onStart} />}
      {view === 'calorie' && <NutritionView body={body} onWeightLogged={onChanged} />}
      {view === 'dieta' && <DietView body={body} />}
      {view === 'pasti' && <MealsView targetKcal={target} />}

      <button type="button" className="btn btn--ghost" onClick={onEdit}>
        Modifica i miei dati
      </button>
    </div>
  )
}
