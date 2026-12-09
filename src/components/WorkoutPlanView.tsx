import { useMemo, useState } from 'react'
import { EXERCISES, type ExerciseId } from '../exercises/index.ts'
import type { SavedBody } from '../plan/api.ts'
import { buildWorkoutPlan, describeItem, PLAN_WEEKS, planWeek, WEEKDAYS } from '../plan/workoutPlan.ts'

/** La scheda settimanale: giorni, esercizi, serie e ripetizioni. "Vai" apre l'esercizio nell'Allenamento. */
export default function WorkoutPlanView({ body, onStart }: { body: SavedBody; onStart: (exercise: ExerciseId) => void }) {
  // L'ora si legge una volta all'apertura (non a ogni disegno dello schermo)
  const [now] = useState(() => new Date())
  const week = planWeek(body.planStartedAt, now)
  const plan = useMemo(() => buildWorkoutPlan(body.profile, week), [body.profile, week])
  // 0 = lunedì (la settimana italiana parte da lunedì, getDay() da domenica)
  const today = (now.getDay() + 6) % 7

  return (
    <div className="stack">
      <section className="card plan__head" aria-label="Settimana del piano">
        <div>
          <small>Settimana</small>
          <strong>
            {week} <span>di {PLAN_WEEKS}</span>
          </strong>
        </div>
        <p className="muted">Ogni settimana il carico cresce un po’. Finite le {PLAN_WEEKS}, il ciclo riparte da capo, un po’ più forte di prima.</p>
      </section>

      {plan.days.map((day) => (
        <section key={day.weekday} className={'card planday' + (day.weekday === today ? ' planday--today' : '')} aria-label={WEEKDAYS[day.weekday]}>
          <header>
            <h3>
              {WEEKDAYS[day.weekday]}
              {day.weekday === today && <span className="planday__badge">Oggi</span>}
            </h3>
            <small>
              {day.name} · circa {day.minutes} min
            </small>
          </header>
          <ul>
            {day.items.map((it) => (
              <li key={it.exercise}>
                <div>
                  <strong>{EXERCISES[it.exercise].label}</strong>
                  <small>
                    {describeItem(it)} · recupero {it.restSeconds} s
                  </small>
                </div>
                <button type="button" className="btn btn--small" onClick={() => onStart(it.exercise)}>
                  Vai
                </button>
              </li>
            ))}
          </ul>
        </section>
      ))}

      <section className="card" aria-label="Consigli">
        <h3>Consigli</h3>
        <ul className="tips">
          {plan.tips.map((t) => (
            <li key={t}>{t}</li>
          ))}
        </ul>
        <p className="muted">I giorni senza allenamento sono di riposo: servono per crescere.</p>
      </section>
    </div>
  )
}
