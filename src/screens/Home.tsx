import { useAuth } from '../auth/context.ts'
import { LevelCard, StreakCard } from '../components/GameCards.tsx'
import Loadable from '../components/Loadable.tsx'
import Logo from '../components/Logo.tsx'
import NeedsAccount from '../components/NeedsAccount.tsx'
import { fetchMyProfile, fetchMyStats } from '../game/api.ts'
import { useAsync } from '../game/useAsync.ts'

interface Props {
  onTrain: () => void
  onOpenRecap: () => void
}

export default function Home({ onTrain, onOpenRecap }: Props) {
  const { user } = useAuth()
  if (!user) return <NeedsAccount title="Home" />
  return <HomeContent userId={user.id} onTrain={onTrain} onOpenRecap={onOpenRecap} />
}

function HomeContent({ userId, onTrain, onOpenRecap }: Props & { userId: string }) {
  const stats = useAsync(fetchMyStats, [userId])
  const profile = useAsync(fetchMyProfile, [userId])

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
