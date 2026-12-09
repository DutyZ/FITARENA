import { useState } from 'react'
import { GameApiError } from '../game/api.ts'
import { useAsync } from '../game/useAsync.ts'
import { deleteMeal, fetchMeals, type Meal } from '../plan/api.ts'
import Loadable from './Loadable.tsx'
import MealCapture from './MealCapture.tsx'

const timeFmt = new Intl.DateTimeFormat('it-IT', { hour: '2-digit', minute: '2-digit' })

/** I pasti di oggi, con le calorie rispetto all'obiettivo del giorno, e l'aggiunta con la foto. */
export default function MealsView({ targetKcal }: { targetKcal: number | null }) {
  const [refresh, setRefresh] = useState(0)
  const day = useAsync(fetchMeals, [refresh])
  const [error, setError] = useState<string | null>(null)
  const reload = () => setRefresh((n) => n + 1)

  async function remove(meal: Meal) {
    setError(null)
    try {
      await deleteMeal(meal.id)
      reload()
    } catch (err) {
      setError(err instanceof GameApiError ? err.message : 'Non sono riuscito a cancellare il pasto.')
    }
  }

  return (
    <div className="stack">
      <Loadable state={day}>
        {(d) => {
          const left = targetKcal === null ? null : targetKcal - d.total_kcal
          const pct = targetKcal ? Math.min(100, Math.round((d.total_kcal / targetKcal) * 100)) : 0
          return (
            <>
              <section className="card" aria-label="Calorie di oggi">
                <h3>Oggi</h3>
                <p className="meals__total">
                  <strong>{d.total_kcal}</strong>
                  <span>{targetKcal ? ` / ${targetKcal} kcal` : ' kcal'}</span>
                </p>
                {targetKcal !== null && (
                  <>
                    <div className={'bar' + (left !== null && left < 0 ? ' bar--over' : '')} role="progressbar" aria-valuenow={d.total_kcal} aria-valuemin={0} aria-valuemax={targetKcal}>
                      <span style={{ width: `${pct}%` }} />
                    </div>
                    <p className="muted">{left! >= 0 ? `Ti restano ${left} kcal.` : `Hai superato l’obiettivo di ${-left!} kcal.`}</p>
                  </>
                )}
              </section>

              <MealCapture onAdded={reload} />

              <section className="card" aria-label="Pasti di oggi">
                <h3>Pasti di oggi</h3>
                {d.meals.length === 0 ? (
                  <p className="muted">Nessun pasto registrato oggi.</p>
                ) : (
                  <ul className="history meals__list">
                    {d.meals.map((m) => (
                      <li key={m.id}>
                        <div>
                          <strong>{m.name}</strong>
                          <small>
                            {timeFmt.format(new Date(m.created_at))}
                            {m.grams ? ` · ${m.grams} g` : ''}
                            {m.source === 'photo' ? ' · da foto' : ''}
                          </small>
                        </div>
                        <div className="meals__right">
                          <em>{m.kcal} kcal</em>
                          <button type="button" className="btn btn--ghost btn--small" onClick={() => void remove(m)} aria-label={`Elimina ${m.name}`}>
                            ✕
                          </button>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
                {error && <p className="form__error">{error}</p>}
              </section>
            </>
          )
        }}
      </Loadable>
    </div>
  )
}
