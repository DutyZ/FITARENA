import { useState } from 'react'
import { fetchWellnessBoard } from '../game/api.ts'
import { medal, plural } from '../game/scoring.ts'
import type { LeaderRow, Period, WellnessRow } from '../game/types.ts'
import { useAsync } from '../game/useAsync.ts'
import { rivalry, rivalryText } from '../game/wellness.ts'
import Loadable from './Loadable.tsx'
import Podium from './Podium.tsx'

const PERIODS: { id: Period; label: string }[] = [
  { id: 'week', label: 'Settimana' },
  { id: 'month', label: 'Mese' },
  { id: 'all', label: 'Storica' },
]

/** Adatta una riga "costanza" a quella della classifica normale, così il podio è lo stesso. */
const asLeaderRow = (r: WellnessRow): LeaderRow => ({
  rank: r.rank,
  user_id: r.user_id,
  username: r.username,
  display_name: r.display_name,
  points: r.points,
  valid_reps: r.diet_days,
  plank_seconds: 0,
  workouts: r.weighins,
  is_me: r.is_me,
})

/** Sfida della costanza tra amici: podio, distacchi e serie di pesate di ognuno. */
export default function WellnessBoard({ userId }: { userId: string }) {
  const [period, setPeriod] = useState<Period>('week')
  const board = useAsync(() => fetchWellnessBoard(period), [userId, period])

  return (
    <>
      <div className="seg seg--small" role="tablist" aria-label="Periodo">
        {PERIODS.map((p) => (
          <button key={p.id} type="button" role="tab" aria-selected={period === p.id} className={'seg__item' + (period === p.id ? ' seg__item--active' : '')} onClick={() => setPeriod(p.id)}>
            {p.label}
          </button>
        ))}
      </div>

      <Loadable state={board}>
        {(rows) => {
          const me = rivalry(rows, userId)
          return (
            <>
              <section className="card rivalry" aria-label="La tua sfida">
                <h3>Costanza</h3>
                <p className="muted">Pesata ogni giorno (+3), 7 giorni di fila (+10), calorie giuste (+6) e peso nella direzione giusta (+10). Gli amici vedono solo i punti, mai il tuo peso.</p>
                {me && <p className="rivalry__text">{rivalryText(me)}</p>}
              </section>

              <Podium key={period} rows={rows.map(asLeaderRow)} countLabel={(r) => plural(r.workouts, 'pesata', 'pesate')} />

              <ol className="lb">
                {rows.map((r) => (
                  <li key={r.user_id} className={'lb__row' + (r.is_me ? ' lb__row--me' : '')}>
                    <span className="lb__rank">{(r.points > 0 && medal(r.rank)) || r.rank}</span>
                    <div className="lb__who">
                      <strong>{r.is_me ? 'Tu' : r.display_name}</strong>
                      <small>
                        {r.streak > 0 ? `🔥 ${r.streak} ${r.streak === 1 ? 'giorno' : 'giorni'} · ` : ''}
                        {plural(r.weighins, 'pesata', 'pesate')} · {plural(r.diet_days, 'giorno dieta', 'giorni dieta')}
                      </small>
                    </div>
                    <strong className="lb__points">{r.points}</strong>
                  </li>
                ))}
              </ol>
            </>
          )
        }}
      </Loadable>
    </>
  )
}
