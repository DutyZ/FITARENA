import { useState } from 'react'
import { useAuth } from '../auth/context.ts'
import ChallengesView from '../components/ChallengesView.tsx'
import InviteCard from '../components/InviteCard.tsx'
import FriendsPanel from '../components/FriendsPanel.tsx'
import Loadable from '../components/Loadable.tsx'
import NeedsAccount from '../components/NeedsAccount.tsx'
import Podium from '../components/Podium.tsx'
import RecapView from '../components/RecapView.tsx'
import WellnessBoard from '../components/WellnessBoard.tsx'
import { fetchLeaderboard, fetchMyProfile } from '../game/api.ts'
import { medal, plural } from '../game/scoring.ts'
import type { LeaderRow, Period } from '../game/types.ts'
import { useAsync } from '../game/useAsync.ts'

export type ClassificaView = 'board' | 'podium' | 'recap' | 'sfide' | 'costanza'

const VIEWS: { id: ClassificaView; label: string }[] = [
  { id: 'board', label: 'Classifica' },
  { id: 'podium', label: 'Podio' },
  { id: 'costanza', label: 'Costanza' },
  { id: 'sfide', label: 'Sfide' },
  { id: 'recap', label: 'Recap' },
]

const PERIODS: { id: Period; label: string }[] = [
  { id: 'week', label: 'Settimana' },
  { id: 'month', label: 'Mese' },
  { id: 'all', label: 'Storica' },
]

interface Props {
  view: ClassificaView
  onViewChange: (v: ClassificaView) => void
}

export default function Classifica({ view, onViewChange }: Props) {
  const { user } = useAuth()
  if (!user) return <NeedsAccount title="Classifica" />
  return (
    <section className="screen">
      <h1 className="screen__title">Classifica</h1>
      <div className="stack">
        <div className="seg" role="tablist" aria-label="Classifica, podio o recap">
          {VIEWS.map((v) => (
            <button key={v.id} type="button" role="tab" aria-selected={view === v.id} className={'seg__item' + (view === v.id ? ' seg__item--active' : '')} onClick={() => onViewChange(v.id)}>
              {v.label}
            </button>
          ))}
        </div>
        {view === 'board' && <Board userId={user.id} />}
        {view === 'podium' && <PodiumView userId={user.id} />}
        {view === 'costanza' && <WellnessBoard userId={user.id} />}
        {view === 'sfide' && <ChallengesView userId={user.id} />}
        {view === 'recap' && <RecapView userId={user.id} />}
      </div>
    </section>
  )
}

function PeriodTabs({ period, onChange }: { period: Period; onChange: (p: Period) => void }) {
  return (
    <div className="seg seg--small" role="tablist" aria-label="Periodo">
      {PERIODS.map((p) => (
        <button key={p.id} type="button" role="tab" aria-selected={period === p.id} className={'seg__item' + (period === p.id ? ' seg__item--active' : '')} onClick={() => onChange(p.id)}>
          {p.label}
        </button>
      ))}
    </div>
  )
}

/** Il podio dei primi tre del periodo scelto, con l'elenco di tutti gli altri sotto. */
function PodiumView({ userId }: { userId: string }) {
  const [period, setPeriod] = useState<Period>('week')
  const board = useAsync(() => fetchLeaderboard(period), [userId, period])
  return (
    <>
      <PeriodTabs period={period} onChange={setPeriod} />
      <Loadable state={board}>
        {(rows) => {
          // chi non è sul podio (4° posto in giù, ma anche chi è a 0 punti) resta in elenco sotto
          const onPodium = new Set(rows.filter((r) => r.points > 0).slice(0, 3).map((r) => r.user_id))
          const others = rows.filter((r) => !onPodium.has(r.user_id))
          return (
            <>
              {/* la key rifà l'animazione di salita a ogni cambio di periodo */}
              <Podium key={period} rows={rows} />
              {others.length > 0 && <Rows rows={others} showHint={false} />}
            </>
          )
        }}
      </Loadable>
    </>
  )
}

function Board({ userId }: { userId: string }) {
  const [period, setPeriod] = useState<Period>('week')
  const me = useAsync(fetchMyProfile, [userId])
  const myName = me.data?.display_name ?? 'Un amico'
  const board = useAsync(() => fetchLeaderboard(period), [userId, period])

  return (
    <>
      <PeriodTabs period={period} onChange={setPeriod} />

      <Loadable state={board}>{(rows) => <Rows rows={rows} />}</Loadable>

      <InviteCard displayName={myName} />

      <FriendsPanel userId={userId} onChanged={board.reload} />
    </>
  )
}

function Rows({ rows, showHint = true }: { rows: LeaderRow[]; showHint?: boolean }) {
  const alone = showHint && rows.length <= 1
  return (
    <>
      <ol className="lb">
        {rows.map((r) => (
          <li key={r.user_id} className={'lb__row' + (r.is_me ? ' lb__row--me' : '')}>
            <span className="lb__rank">{(r.points > 0 && medal(r.rank)) || r.rank}</span>
            <div className="lb__who">
              <strong>{r.is_me ? 'Tu' : r.display_name}</strong>
              <small>
                @{r.username} · {plural(r.workouts, 'allenamento', 'allenamenti')} · {r.valid_reps} rip.
              </small>
            </div>
            <strong className="lb__points">{r.points}</strong>
          </li>
        ))}
      </ol>
      {alone && <p className="muted">Sei solo in classifica: aggiungi un amico qui sotto per sfidarlo!</p>}
    </>
  )
}
