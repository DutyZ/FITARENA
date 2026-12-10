import { useState } from 'react'
import { GameApiError } from '../game/api.ts'
import { useAsync } from '../game/useAsync.ts'
import { addMeal, deleteFavoriteMeal, deleteMeal, fetchFavoriteMeals, fetchMeals, fetchMealsWeek, fetchRecentMeals, saveFavoriteMeal, type Meal, type QuickMeal } from '../plan/api.ts'
import CountUp from './CountUp.tsx'
import Loadable from './Loadable.tsx'
import MealCapture from './MealCapture.tsx'
import Ring from './Ring.tsx'
import WeekBars from './WeekBars.tsx'

const timeFmt = new Intl.DateTimeFormat('it-IT', { hour: '2-digit', minute: '2-digit' })

/** I pasti di oggi, con le calorie rispetto all'obiettivo del giorno, e l'aggiunta con la foto. */
export default function MealsView({ targetKcal }: { targetKcal: number | null }) {
  const [refresh, setRefresh] = useState(0)
  const day = useAsync(fetchMeals, [refresh])
  const week = useAsync(() => fetchMealsWeek(7), [refresh])
  const recent = useAsync(() => fetchRecentMeals(8), [refresh])
  const favorites = useAsync(fetchFavoriteMeals, [refresh])
  const [error, setError] = useState<string | null>(null)
  const reload = () => setRefresh((n) => n + 1)

  async function again(m: QuickMeal) {
    setError(null)
    try {
      await addMeal({ name: m.name, kcal: m.kcal, grams: m.grams, protein_g: m.protein_g, carbs_g: m.carbs_g, fat_g: m.fat_g, source: 'manual' })
      reload()
    } catch (err) {
      setError(err instanceof GameApiError ? err.message : 'Non sono riuscito ad aggiungere il pasto.')
    }
  }

  async function star(meal: Meal) {
    setError(null)
    try {
      await saveFavoriteMeal({ name: meal.name, kcal: meal.kcal, grams: meal.grams, protein_g: meal.protein_g, carbs_g: meal.carbs_g, fat_g: meal.fat_g })
      reload()
    } catch (err) {
      setError(err instanceof GameApiError ? err.message : 'Non sono riuscito a salvare il preferito.')
    }
  }

  async function unstar(id: string) {
    setError(null)
    try {
      await deleteFavoriteMeal(id)
      reload()
    } catch (err) {
      setError(err instanceof GameApiError ? err.message : 'Non sono riuscito a togliere il preferito.')
    }
  }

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
          return (
            <>
              <section className="card todayring" aria-label="Calorie di oggi">
                {targetKcal !== null ? (
                  <Ring value={d.total_kcal} max={targetKcal} size={124} label={`${d.total_kcal} calorie su ${targetKcal}`}>
                    <strong>
                      <CountUp value={d.total_kcal} />
                    </strong>
                    <small>/ {targetKcal} kcal</small>
                  </Ring>
                ) : (
                  <p className="meals__total">
                    <strong>
                      <CountUp value={d.total_kcal} />
                    </strong>
                    <span> kcal</span>
                  </p>
                )}
                <div>
                  <h3>Oggi</h3>
                  {targetKcal !== null && <p className="muted">{left! >= 0 ? `Ti restano ${left} kcal.` : `Hai superato l’obiettivo di ${-left!} kcal.`}</p>}
                  <p className="muted">{d.meals.length === 0 ? 'Ancora nessun pasto.' : `${d.meals.length} ${d.meals.length === 1 ? 'pasto' : 'pasti'} registrati.`}</p>
                </div>
              </section>

              <MealCapture onAdded={reload} />

              <QuickMeals favorites={favorites.data ?? []} recent={recent.data ?? []} onAdd={(m) => void again(m)} onUnstar={(id) => void unstar(id)} />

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
                            {m.source === 'photo' ? ' · da foto' : m.source === 'text' ? ' · stima da testo' : ''}
                          </small>
                        </div>
                        <div className="meals__right">
                          <em>{m.kcal} kcal</em>
                          <button type="button" className="btn btn--ghost btn--small meals__star" onClick={() => void star(m)} aria-label={`Salva ${m.name} tra i preferiti`} title="Salva tra i preferiti">
                            ☆
                          </button>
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

              <section className="card" aria-label="Ultimi 7 giorni">
                <h3>Ultimi 7 giorni</h3>
                <Loadable state={week}>{(days) => <WeekBars days={days} target={targetKcal} />}</Loadable>
              </section>
            </>
          )
        }}
      </Loadable>
    </div>
  )
}

/** Preferiti e ultimi pasti: un tocco per rimetterli nella giornata. */
function QuickMeals({ favorites, recent, onAdd, onUnstar }: { favorites: QuickMeal[]; recent: QuickMeal[]; onAdd: (m: QuickMeal) => void; onUnstar: (id: string) => void }) {
  const favNames = new Set(favorites.map((f) => f.name.toLowerCase()))
  const others = recent.filter((m) => !favNames.has(m.name.toLowerCase()))
  if (favorites.length === 0 && others.length === 0) return null
  return (
    <section className="card" aria-label="Pasti veloci">
      <h3>Di nuovo?</h3>
      <p className="muted">Tocca un pasto per aggiungerlo a oggi.</p>
      {favorites.length > 0 && (
        <ul className="quickmeals" aria-label="Preferiti">
          {favorites.map((m) => (
            <li key={m.id}>
              <button type="button" onClick={() => onAdd(m)}>
                ★ {m.name} <small>{m.kcal} kcal</small>
              </button>
              <button type="button" aria-label={`Togli ${m.name} dai preferiti`} onClick={() => m.id && onUnstar(m.id)}>
                ✕
              </button>
            </li>
          ))}
        </ul>
      )}
      {others.length > 0 && (
        <ul className="quickmeals" aria-label="Recenti">
          {others.map((m) => (
            <li key={m.name}>
              <button type="button" onClick={() => onAdd(m)}>
                {m.name} <small>{m.kcal} kcal</small>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
