import { useState } from 'react'
import { fetchRecap } from '../game/api.ts'
import { formatDuration, formatMonth, formatPeriodRange, medal } from '../game/scoring.ts'
import type { Recap, RecapExercise, RecapPeriod } from '../game/types.ts'
import { useAsync } from '../game/useAsync.ts'
import Loadable from './Loadable.tsx'

/** Riepilogo di fine settimana / fine mese: vincitore, miglior esercizio, miei progressi. */
export default function RecapView({ userId }: { userId: string }) {
  const [period, setPeriod] = useState<RecapPeriod>('week')
  const [offset, setOffset] = useState(1) // 1 = periodo appena concluso, 0 = in corso
  const recap = useAsync(() => fetchRecap(period, offset), [userId, period, offset])

  return (
    <div className="stack">
      <div className="seg" role="tablist" aria-label="Periodo del recap">
        {(['week', 'month'] as const).map((p) => (
          <button key={p} type="button" role="tab" aria-selected={period === p} className={'seg__item' + (period === p ? ' seg__item--active' : '')} onClick={() => setPeriod(p)}>
            {p === 'week' ? 'Settimana' : 'Mese'}
          </button>
        ))}
      </div>
      <div className="seg seg--small" role="tablist" aria-label="Concluso o in corso">
        <button type="button" role="tab" aria-selected={offset === 1} className={'seg__item' + (offset === 1 ? ' seg__item--active' : '')} onClick={() => setOffset(1)}>
          {period === 'week' ? 'Scorsa' : 'Scorso'}
        </button>
        <button type="button" role="tab" aria-selected={offset === 0} className={'seg__item' + (offset === 0 ? ' seg__item--active' : '')} onClick={() => setOffset(0)}>
          In corso
        </button>
      </div>

      <Loadable state={recap}>{(r) => <RecapBody recap={r} />}</Loadable>
    </div>
  )
}

function RecapBody({ recap: r }: { recap: Recap }) {
  const title = r.period === 'month' ? `Recap di ${formatMonth(r.start)}` : `Recap ${formatPeriodRange(r.start, r.end)}`
  const empty = r.participants === 0
  const maxPoints = Math.max(1, ...r.by_exercise.map((e) => e.points))

  return (
    <>
      <h2 className="recap__title">
        {title}
        {!r.is_complete && <span className="recap__live">in corso</span>}
      </h2>

      {empty ? (
        <div className="notice">
          <strong>Nessun allenamento in questo periodo</strong>
          <p>Né tu né i tuoi amici avete ancora salvato allenamenti.</p>
        </div>
      ) : (
        <>
          <section className={'card winner' + (r.is_winner ? ' winner--me' : '')} aria-label="Vincitore">
            <span className="winner__trophy" aria-hidden="true">
              🏆
            </span>
            <div>
              <small>{r.is_complete ? 'Vincitore' : 'In testa'}</small>
              <h3>{r.is_winner ? 'Tu!' : r.winner?.display_name}</h3>
              <p>
                {r.winner?.points} punti
                {r.winner_best_exercise && !r.is_winner && ` · punto di forza: ${r.winner_best_exercise.label}`}
              </p>
            </div>
          </section>

          <ol className="podium" aria-label="Podio">
            {r.podium.map((p) => (
              <li key={p.user_id} className={p.is_me ? 'podium__me' : undefined}>
                <span>{medal(p.rank) || p.rank}</span>
                <strong>{p.is_me ? 'Tu' : p.display_name}</strong>
                <em>{p.points} pt</em>
              </li>
            ))}
          </ol>
        </>
      )}

      <section className="card" aria-label="I tuoi progressi">
        <h3>I tuoi progressi</h3>
        <p className="recap__big">
          {r.me.points} <span>punti</span>
          {r.me.rank !== null && r.me.points > 0 && <em> · {r.me.rank}° posto</em>}
        </p>
        <Delta recap={r} />
        <div className="reps__counters">
          <Stat label="Rip. valide" value={r.me.valid_reps} />
          <Stat label="Allenamenti" value={r.me.workouts} />
          <Stat label="Giorni attivi" value={r.me.active_days} />
        </div>
        {r.me.plank_seconds > 0 && <p className="muted">Plank totale: {formatDuration(r.me.plank_seconds)}</p>}
      </section>

      {r.best_exercise && (
        <section className="card" aria-label="Miglior esercizio">
          <h3>Il tuo miglior esercizio</h3>
          <p className="recap__best">
            {r.best_exercise.label} <span>{r.best_exercise.points} punti</span>
          </p>
          <ul className="bars">
            {r.by_exercise.map((e) => (
              <ExerciseBar key={e.exercise} e={e} max={maxPoints} />
            ))}
          </ul>
        </section>
      )}
    </>
  )
}

function Delta({ recap: r }: { recap: Recap }) {
  if (r.previous.points === 0) {
    return <p className="muted">{r.me.points > 0 ? 'Nel periodo precedente non avevi allenamenti: un ottimo inizio!' : 'Nessun confronto disponibile.'}</p>
  }
  const up = r.delta_points >= 0
  return (
    <p className={'delta ' + (up ? 'delta--up' : 'delta--down')}>
      {up ? '▲' : '▼'} {up ? '+' : ''}
      {r.delta_points} punti{r.delta_pct !== null && ` (${r.delta_pct > 0 ? '+' : ''}${r.delta_pct}%)`} rispetto al periodo precedente ({r.previous.points})
    </p>
  )
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div className="counter">
      <strong>{value}</strong>
      <span>{label}</span>
    </div>
  )
}

function ExerciseBar({ e, max }: { e: RecapExercise; max: number }) {
  return (
    <li>
      <span>{e.label}</span>
      <div className="bar">
        <span style={{ width: `${(e.points / max) * 100}%` }} />
      </div>
      <em>{e.points}</em>
    </li>
  )
}
