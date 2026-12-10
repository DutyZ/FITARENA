import { levelProgress } from '../game/scoring.ts'
import CountUp from './CountUp.tsx'
import type { LevelInfo, MyBadge, MyStats } from '../game/types.ts'

export function LevelCard({ level, points }: { level: LevelInfo; points: number }) {
  const progress = levelProgress(level, points)
  return (
    <section className="card level" aria-label="Livello">
      <div className="level__head">
        <div>
          <small>Livello {level.level}</small>
          <h2>{level.name}</h2>
        </div>
        <strong className="level__points">
          <CountUp value={points} /> pt
        </strong>
      </div>
      <div className="bar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(progress.ratio * 100)}>
        <span style={{ width: `${progress.ratio * 100}%` }} />
      </div>
      <small className="level__next">
        {progress.remaining === null ? 'Livello massimo raggiunto 🏆' : `${progress.remaining} punti al livello ${level.next_level}: ${level.next_name}`}
      </small>
    </section>
  )
}

export function StreakCard({ streak }: { streak: MyStats['streak'] }) {
  const hint = streak.trained_today
    ? 'Oggi ti sei già allenato ✓'
    : streak.current > 0
      ? 'Allenati oggi per non perderla'
      : 'Allenati oggi per iniziare una serie'
  return (
    <section className={'card streak' + (streak.current > 0 ? ' streak--hot' : '')} aria-label="Serie giornaliera">
      <span className="streak__flame" aria-hidden="true">
        🔥
      </span>
      <div>
        <h2>
          <CountUp value={streak.current} /> {streak.current === 1 ? 'giorno' : 'giorni'} di fila
        </h2>
        <small>
          {hint} · record {streak.longest}
        </small>
      </div>
    </section>
  )
}

export function BadgeGrid({ badges }: { badges: MyBadge[] }) {
  return (
    <ul className="badges">
      {badges.map((b) => (
        <li key={b.code} className={'badges__item' + (b.earned_at ? ' badges__item--earned' : '')} title={b.description}>
          <span className="badges__icon" aria-hidden="true">
            {b.icon}
          </span>
          <strong>{b.name}</strong>
          <small>{b.earned_at ? 'Ottenuto' : b.description}</small>
        </li>
      ))}
    </ul>
  )
}
