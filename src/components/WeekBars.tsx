import type { DayTotal } from '../plan/api.ts'

const dayFmt = new Intl.DateTimeFormat('it-IT', { weekday: 'short' })

/** Le calorie degli ultimi giorni, con la linea dell'obiettivo. */
export default function WeekBars({ days, target }: { days: DayTotal[]; target: number | null }) {
  const max = Math.max(target ?? 0, ...days.map((d) => d.total_kcal), 1)
  const eaten = days.filter((d) => d.total_kcal > 0)
  const average = eaten.length > 0 ? Math.round(eaten.reduce((t, d) => t + d.total_kcal, 0) / eaten.length) : null

  return (
    <figure className="weekbars">
      <div className="weekbars__plot" role="img" aria-label={`Calorie degli ultimi ${days.length} giorni`}>
        {target !== null && <span className="weekbars__target" style={{ bottom: `${(target / max) * 100}%` }} />}
        {days.map((d) => {
          const over = target !== null && d.total_kcal > target
          return (
            <div key={d.day} className="weekbars__col" title={`${d.total_kcal} kcal`}>
              <span className={'weekbars__bar' + (over ? ' weekbars__bar--over' : '')} style={{ height: `${(d.total_kcal / max) * 100}%` }} />
              <small>{dayFmt.format(new Date(`${d.day}T00:00:00`)).slice(0, 3)}</small>
            </div>
          )
        })}
      </div>
      <figcaption className="muted">
        {average === null ? 'Ancora nessun pasto registrato in questi giorni.' : `Media dei giorni con pasti: ${average} kcal.`}
        {target !== null ? ` Linea: il tuo obiettivo (${target}).` : ''}
      </figcaption>
    </figure>
  )
}
