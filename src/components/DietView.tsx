import { useMemo, useState } from 'react'
import { GameApiError } from '../game/api.ts'
import { addMeal, setMealsPerDay, type SavedBody } from '../plan/api.ts'
import { computeNutrition } from '../plan/body.ts'
import { alternativesFor, buildDietDay, buildDietWeek, proteinGoal, type DietItem } from '../plan/diet.ts'
import { isoDay, loadDietPrefs, saveDietPrefs, weekMonday, weekSeed, type DietPrefs } from '../plan/dietPrefs.ts'
import { SLOT_LABEL, SLOTS, type Slot } from '../plan/foods.ts'
import { WEEKDAYS } from '../plan/workoutPlan.ts'

/** La dieta di ogni giorno: colazione, pranzo, spuntino e cena che arrivano alle tue calorie. Cambia quello che vuoi. */
export default function DietView({ body, onEaten }: { body: SavedBody; onEaten?: () => void }) {
  const [now] = useState(() => new Date())
  const today = isoDay(now)
  const nutrition = useMemo(() => computeNutrition(body.profile), [body.profile])
  const target = nutrition.dailyKcal
  const [prefs, setPrefs] = useState<DietPrefs>(() => loadDietPrefs())
  const [selected, setSelected] = useState((now.getDay() + 6) % 7)
  const [changing, setChanging] = useState<Slot | null>(null)
  const [busy, setBusy] = useState<Slot | null>(null)
  const [error, setError] = useState<string | null>(null)

  const opts = useMemo(() => ({ vegetarian: prefs.vegetarian, direction: nutrition.direction, slots: prefs.slots }), [prefs.vegetarian, nutrition.direction, prefs.slots])
  const monday = useMemo(() => weekMonday(now), [now])
  const week = useMemo(() => buildDietWeek(target, opts, weekSeed(now)), [target, opts, now])
  const date = useMemo(() => {
    const d = new Date(monday)
    d.setDate(d.getDate() + selected)
    return d
  }, [monday, selected])
  const day = isoDay(date)

  const day_ = useMemo(() => {
    const base = Object.fromEntries(week[selected].items.map((i) => [i.slot, i.recipeId]))
    return buildDietDay(target, opts, { ...base, ...(prefs.picks[day] ?? {}) })
  }, [week, selected, target, opts, prefs.picks, day])

  const update = (next: DietPrefs) => {
    setPrefs(next)
    saveDietPrefs(next, today)
  }

  /** Aggiunge o toglie un pasto dalla giornata (almeno uno resta). */
  const toggleSlot = (slot: Slot) => {
    const has = prefs.slots.includes(slot)
    if (has && prefs.slots.length === 1) return
    const slots = SLOTS.filter((s) => (s === slot ? !has : prefs.slots.includes(s)))
    update({ ...prefs, slots })
    setChanging(null)
    // il database sa quanti pasti fai: per i punti "calorie giuste" ne bastano meno
    void setMealsPerDay(slots.length).catch(() => {})
  }

  const pick = (slot: Slot, recipeId: string) => {
    update({ ...prefs, picks: { ...prefs.picks, [day]: { ...(prefs.picks[day] ?? {}), [slot]: recipeId } }, eaten: { ...prefs.eaten, [day]: (prefs.eaten[day] ?? []).filter((s) => s !== slot) } })
    setChanging(null)
  }

  async function eat(item: DietItem) {
    if (busy) return
    setBusy(item.slot)
    setError(null)
    try {
      await addMeal({
        name: item.name,
        kcal: item.kcal,
        grams: Math.min(5000, item.ingredients.reduce((t, i) => t + i.grams, 0)),
        protein_g: Math.round(item.protein),
        carbs_g: Math.round(item.carbs),
        fat_g: Math.round(item.fat),
        source: 'manual',
        items: item.ingredients.slice(0, 20),
      })
      update({ ...prefs, eaten: { ...prefs.eaten, [day]: [...new Set([...(prefs.eaten[day] ?? []), item.slot])] } })
      onEaten?.()
    } catch (e) {
      setError(e instanceof GameApiError ? e.message : 'Non sono riuscito ad aggiungere il pasto.')
    } finally {
      setBusy(null)
    }
  }

  const eatenSlots = new Set(prefs.eaten[day] ?? [])
  const eatenKcal = day_.items.filter((i) => eatenSlots.has(i.slot)).reduce((t, i) => t + i.kcal, 0)
  const isToday = day === today

  return (
    <div className="stack">
      <section className="card diet__head" aria-label="La tua dieta">
        <div>
          <small>Obiettivo di oggi</small>
          <strong>
            {target} <span>kcal</span>
          </strong>
        </div>
        <div>
          <small>Proteine</small>
          <strong>
            ~{proteinGoal(body.profile.weightKg, nutrition.direction)} <span>g</span>
          </strong>
        </div>
        <label className="diet__veg">
          <input type="checkbox" checked={prefs.vegetarian} onChange={(e) => update({ ...prefs, vegetarian: e.target.checked })} />
          <span>Vegetariano</span>
        </label>
        <p className="muted">
          Un menu per ogni giorno che arriva alle tue calorie. Cambia i piatti che non ti piacciono, oppure scegli tu: le porzioni si adattano da sole. Quando mangi, tocca “Mangiato”: finisce nel diario e ti fa guadagnare punti costanza.
        </p>
      </section>

      <section className="card" aria-label="Pasti al giorno">
        <h3>Quanti pasti fai?</h3>
        <div className="slotpick" role="group" aria-label="Pasti della giornata">
          {SLOTS.map((slot) => (
            <button key={slot} type="button" aria-pressed={prefs.slots.includes(slot)} className={'slotpick__item' + (prefs.slots.includes(slot) ? ' slotpick__item--on' : '')} onClick={() => toggleSlot(slot)}>
              {SLOT_LABEL[slot]}
            </button>
          ))}
        </div>
        <p className="muted">
          {prefs.slots.length === 4
            ? 'Quattro pasti al giorno. Se salti la colazione o lo spuntino, toglili: le calorie si ripartiscono sugli altri.'
            : prefs.slots.length === 1
              ? 'Un solo pasto abbondante: le calorie del giorno sono tutte lì (lo compongo con più piatti).'
              : `${prefs.slots.length} pasti al giorno: le calorie si ripartiscono tra questi.`}
        </p>
      </section>

      <div className="daychips" role="tablist" aria-label="Giorno della settimana">
        {WEEKDAYS.map((name, i) => {
          const d = new Date(monday)
          d.setDate(d.getDate() + i)
          const iso = isoDay(d)
          return (
            <button key={name} type="button" role="tab" aria-selected={i === selected} className={'daychip' + (i === selected ? ' daychip--active' : '') + (iso === today ? ' daychip--today' : '')} onClick={() => { setSelected(i); setChanging(null) }}>
              <span>{name.slice(0, 3)}</span>
              <small>{d.getDate()}</small>
            </button>
          )
        })}
      </div>

      {day_.items.map((item) => {
        const slot = item.slot
        const done = eatenSlots.has(slot)
        return (
          <section key={slot} className={'card meal' + (done ? ' meal--done' : '')} aria-label={SLOT_LABEL[slot]}>
            <header>
              <small>{SLOT_LABEL[slot]}</small>
              <strong className="meal__kcal">
                {item.kcal} <span>kcal</span>
              </strong>
            </header>
            <h3 className="meal__name">{item.name}</h3>
            {item.recipeIds.length > 1 && <p className="meal__big">Pasto abbondante: {item.recipeIds.length} piatti</p>}
            <p className="meal__macros">
              P {Math.round(item.protein)} g · C {Math.round(item.carbs)} g · G {Math.round(item.fat)} g{item.scale !== 1 ? ` · porzione ×${item.scale}` : ''}
            </p>
            <details className="meal__ingredients">
              <summary>Ingredienti</summary>
              <ul>
                {item.ingredients.map((ing) => (
                  <li key={ing.name}>
                    <span>{ing.name}</span>
                    <small>
                      {ing.grams} g · {ing.kcal} kcal
                    </small>
                  </li>
                ))}
              </ul>
            </details>
            <div className="btn-row btn-row--even">
              <button type="button" className={'btn' + (done ? ' btn--ghost' : '')} disabled={done || busy !== null || !isToday} onClick={() => void eat(item)}>
                {done ? '✓ Mangiato' : busy === slot ? 'Aggiungo…' : isToday ? 'Mangiato' : 'Solo oggi'}
              </button>
              <button type="button" className="btn btn--ghost" onClick={() => setChanging(changing === slot ? null : slot)}>
                {changing === slot ? 'Chiudi' : 'Cambia'}
              </button>
            </div>
            {changing === slot && (
              <ul className="alts" aria-label={`Alternative per ${SLOT_LABEL[slot].toLowerCase()}`}>
                {alternativesFor(slot, target, opts).map((alt) => (
                  <li key={alt.recipeId}>
                    <button type="button" className={alt.recipeId === item.recipeId ? 'alts__current' : undefined} onClick={() => pick(slot, alt.recipeId)}>
                      <span>{alt.name}</span>
                      <small>
                        {alt.kcal} kcal · P {Math.round(alt.protein)} g
                      </small>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        )
      })}

      <section className="card" aria-label="Totale del giorno">
        <h3>Totale del giorno</h3>
        <p className="diet__total">
          <strong>{day_.kcal}</strong> / {target} kcal
        </p>
        <div className="bar" role="progressbar" aria-valuenow={eatenKcal} aria-valuemin={0} aria-valuemax={target}>
          <span style={{ width: `${Math.min(100, Math.round((eatenKcal / target) * 100))}%` }} />
        </div>
        <p className="muted">
          Mangiato: {eatenKcal} kcal · Proteine {Math.round(day_.protein)} g · Carboidrati {Math.round(day_.carbs)} g · Grassi {Math.round(day_.fat)} g
        </p>
        {error && <p className="form__error">{error}</p>}
        <p className="muted">Sono suggerimenti indicativi, non una prescrizione: in caso di allergie, patologie o gravidanza segui il tuo medico o nutrizionista.</p>
      </section>
    </div>
  )
}
