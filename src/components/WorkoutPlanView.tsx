import { useMemo, useState } from 'react'
import { EXERCISES, type ExerciseId } from '../exercises/index.ts'
import ExerciseDemo from './ExerciseDemo.tsx'
import type { SavedBody } from '../plan/api.ts'
import { buildIcs } from '../plan/calendar.ts'
import { MAX_STAGE, BLOCK_WEEKS, buildWorkoutPlan, describeItem, planPosition, STAGE_NAMES, WEEKDAYS } from '../plan/workoutPlan.ts'

/** La scheda settimanale: giorni, esercizi, serie e ripetizioni. Si rinnova da sola ogni 2 settimane. */
export default function WorkoutPlanView({ body, onStart }: { body: SavedBody; onStart: (exercise: ExerciseId) => void }) {
  // L'ora si legge una volta all'apertura (non a ogni disegno dello schermo)
  const [now] = useState(() => new Date())
  const pos = planPosition(body.planStartedAt, now)
  const plan = useMemo(() => buildWorkoutPlan(body.profile, pos.block, pos.weekInBlock), [body.profile, pos.block, pos.weekInBlock])
  // 0 = lunedì (la settimana italiana parte da lunedì, getDay() da domenica)
  const today = (now.getDay() + 6) % 7
  const justRenewed = pos.block > 0 && pos.weekInBlock === 1

  return (
    <div className="stack">
      <section className="card plan__head" aria-label="Fase del piano">
        <div>
          <small>Fase {plan.stage + 1}</small>
          <strong>{plan.stageName}</strong>
        </div>
        <p className="muted">
          Settimana {pos.weekInBlock} di {BLOCK_WEEKS}. La scheda si rinnova tra {pos.daysToNextBlock} {pos.daysToNextBlock === 1 ? 'giorno' : 'giorni'}, con esercizi nuovi.
          {plan.stage < MAX_STAGE ? ` Ogni 4 settimane sale la fase: la prossima è ${STAGE_NAMES[plan.stage + 1]}.` : ' Sei alla fase massima: continuiamo ad alzare il carico.'}
        </p>
      </section>

      {justRenewed && (
        <p className="notice notice--ok" role="status">
          <strong>Scheda rinnovata!</strong> Da questa settimana ci sono esercizi nuovi.
        </p>
      )}

      {plan.days.map((day) => (
        <section key={day.weekday} className={'card planday' + (day.weekday === today ? ' planday--today' : '')} aria-label={WEEKDAYS[day.weekday]}>
          <header>
            <h3>
              {WEEKDAYS[day.weekday]}
              {day.weekday === today && <span className="planday__badge">Oggi</span>}
            </h3>
            <small>
              {day.name} · {day.items.length} esercizi · circa {day.minutes} min
            </small>
          </header>
          <ul>
            {day.items.map((it) => (
              <li key={it.exercise}>
                <div>
                  <strong>{it.label}</strong>
                  <small>
                    {describeItem(it)} · recupero {it.restSeconds} s
                    {it.trackAs && it.trackAs !== it.exercise ? ` · si conta come ${EXERCISES[it.trackAs].label.toLowerCase()}` : ''}
                    {!it.trackAs ? ' · senza conteggio' : ''}
                  </small>
                  <details className="planday__how">
                    <summary>Come si fa</summary>
                    <p>{it.howTo}</p>
                    <ExerciseDemo exerciseId={it.exercise} title={it.label} compact />
                  </details>
                </div>
                {it.trackAs && (
                  <button type="button" className="btn btn--small" onClick={() => onStart(it.trackAs!)}>
                    Vai
                  </button>
                )}
              </li>
            ))}
          </ul>
        </section>
      ))}

      <ReminderCard weekdays={plan.days.map((d) => d.weekday)} />

      <section className="card" aria-label="Consigli">
        <h3>Consigli</h3>
        <ul className="tips">
          {plan.tips.map((t) => (
            <li key={t}>{t}</li>
          ))}
        </ul>
        <p className="muted">I giorni senza allenamento sono di riposo: servono per crescere. Gli esercizi “senza conteggio” li fai a occhio: l’app non li riconosce ancora con la telecamera.</p>
      </section>
    </div>
  )
}

const TIME_KEY = 'fitarena.reminder-time'

/** Promemoria: un evento ripetuto nel calendario del telefono, nei giorni della scheda. */
function ReminderCard({ weekdays }: { weekdays: number[] }) {
  const [time, setTime] = useState(() => {
    try {
      return localStorage.getItem(TIME_KEY) ?? '18:00'
    } catch {
      return '18:00'
    }
  })
  const [msg, setMsg] = useState<string | null>(null)

  function add() {
    try {
      const ics = buildIcs({ weekdays, time })
      try {
        localStorage.setItem(TIME_KEY, time)
      } catch {
        // la scelta dell'orario non resta, pazienza
      }
      const url = URL.createObjectURL(new Blob([ics], { type: 'text/calendar;charset=utf-8' }))
      const a = document.createElement('a')
      a.href = url
      a.download = 'fitarena-allenamenti.ics'
      document.body.append(a)
      a.click()
      a.remove()
      URL.revokeObjectURL(url)
      setMsg('Fatto: apri il file scaricato e conferma nel calendario. Riceverai un avviso 15 minuti prima.')
    } catch {
      setMsg('Scegli un orario valido.')
    }
  }

  return (
    <section className="card" aria-label="Promemoria">
      <h3>Promemoria</h3>
      <p className="muted">Aggiungi i giorni della scheda al calendario del telefono: ricevi un avviso prima di ogni allenamento.</p>
      <div className="friends__add">
        <input type="time" value={time} onChange={(e) => setTime(e.target.value)} aria-label="A che ora ti alleni" />
        <button type="button" className="btn btn--small" onClick={add}>
          Aggiungi al calendario
        </button>
      </div>
      {msg && <p className="muted">{msg}</p>}
    </section>
  )
}
