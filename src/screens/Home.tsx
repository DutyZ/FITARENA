import { useState } from 'react'
import { useAuth } from '../auth/context.ts'
import { LevelCard, StreakCard } from '../components/GameCards.tsx'
import Loadable from '../components/Loadable.tsx'
import Logo from '../components/Logo.tsx'
import NeedsAccount from '../components/NeedsAccount.tsx'
import { fetchMyProfile, fetchMyStats } from '../game/api.ts'
import { useAsync } from '../game/useAsync.ts'
import { fetchBody } from '../plan/api.ts'
import { buildWorkoutPlan, planPosition, sessionForToday, WEEKDAYS } from '../plan/workoutPlan.ts'

interface Props {
  onTrain: () => void
  onOpenRecap: () => void
  onOpenPlan: () => void
}

export default function Home({ onTrain, onOpenRecap, onOpenPlan }: Props) {
  const { user } = useAuth()
  if (!user) return <NeedsAccount title="Home" />
  return <HomeContent userId={user.id} onTrain={onTrain} onOpenRecap={onOpenRecap} onOpenPlan={onOpenPlan} />
}

function HomeContent({ userId, onTrain, onOpenRecap, onOpenPlan }: Props & { userId: string }) {
  const stats = useAsync(fetchMyStats, [userId])
  const profile = useAsync(fetchMyProfile, [userId])
  const body = useAsync(fetchBody, [userId])

  return (
    <section className="screen">
      <div className="app__brand">
        <Logo size={30} />
      </div>
      <h1 className="screen__title">Ciao{profile.data ? `, ${profile.data.display_name}` : ''}</h1>
      <div className="stack">
        <Loadable state={stats}>
          {(s) => (
            <>
              <StreakCard streak={s.streak} />
              <LevelCard level={s.level} points={s.totals.points} />
              <div className="reps__counters reps__counters--two">
                <div className="counter">
                  <strong>{s.week_points}</strong>
                  <span>Punti questa settimana</span>
                </div>
                <div className="counter">
                  <strong>{s.month_points}</strong>
                  <span>Punti questo mese</span>
                </div>
              </div>
            </>
          )}
        </Loadable>
        <Loadable state={body}>{({ body: saved }) => <TodayCard body={saved} onOpenPlan={onOpenPlan} />}</Loadable>
        <button type="button" className="btn" onClick={onTrain}>
          Allenati ora
        </button>
        <button type="button" className="btn btn--ghost" onClick={onOpenRecap}>
          Recap della settimana
        </button>
      </div>
    </section>
  )
}

/** Cosa c'è in scheda oggi (o quando è il prossimo allenamento). */
function TodayCard({ body, onOpenPlan }: { body: Awaited<ReturnType<typeof fetchBody>>['body']; onOpenPlan: () => void }) {
  // L'ora si legge una volta all'apertura (non a ogni disegno dello schermo)
  const [now] = useState(() => new Date())
  if (!body) {
    return (
      <section className="card" aria-label="Il tuo piano">
        <h3>Il tuo piano</h3>
        <p className="muted">Inserisci i tuoi dati e ti preparo la scheda e le calorie per arrivare al tuo obiettivo.</p>
        <button type="button" className="btn btn--small" onClick={onOpenPlan}>
          Crea il piano
        </button>
      </section>
    )
  }
  const pos = planPosition(body.planStartedAt, now)
  const plan = buildWorkoutPlan(body.profile, pos.block, pos.weekInBlock)
  const { today, next } = sessionForToday(plan, (now.getDay() + 6) % 7)
  return (
    <section className="card" aria-label="Scheda di oggi">
      <h3>Oggi in scheda</h3>
      {today ? (
        <p>
          <strong>{today.name}</strong> · {today.items.length} esercizi · circa {today.minutes} min
        </p>
      ) : (
        <p>
          Oggi è giorno di <strong>riposo</strong>.{next ? ` Prossimo allenamento: ${WEEKDAYS[next.weekday].toLowerCase()} (${next.name}).` : ''}
        </p>
      )}
      <button type="button" className="btn btn--ghost btn--small" onClick={onOpenPlan}>
        Apri la scheda
      </button>
    </section>
  )
}
