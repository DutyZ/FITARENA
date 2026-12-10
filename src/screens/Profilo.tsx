import { useState, type FormEvent } from 'react'
import { useAuth } from '../auth/context.ts'
import { BadgeGrid, LevelCard, StreakCard } from '../components/GameCards.tsx'
import Loadable from '../components/Loadable.tsx'
import MyDataCard from '../components/MyDataCard.tsx'
import Tutorial from '../components/Tutorial.tsx'
import NeedsAccount from '../components/NeedsAccount.tsx'
import NewPasswordForm from '../components/NewPasswordForm.tsx'
import { fetchMyProfile, fetchMyStats, fetchRecentWorkouts, GameApiError, updateDisplayName } from '../game/api.ts'
import LegalLinks from '../components/LegalLinks.tsx'
import { formatDuration, plural } from '../game/scoring.ts'
import type { ExerciseStats, MyStats } from '../game/types.ts'
import { useAsync } from '../game/useAsync.ts'

export default function Profilo() {
  const { user, signOut } = useAuth()
  if (!user) return <NeedsAccount title="Profilo" />
  return <ProfiloContent userId={user.id} email={user.email ?? ''} onSignOut={signOut} />
}

const dateFmt = new Intl.DateTimeFormat('it-IT', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })

function ProfiloContent({ userId, email, onSignOut }: { userId: string; email: string; onSignOut: () => Promise<void> }) {
  const profile = useAsync(fetchMyProfile, [userId])
  const stats = useAsync(fetchMyStats, [userId])
  const recent = useAsync(() => fetchRecentWorkouts(12), [userId])
  const [replay, setReplay] = useState(false)

  return (
    <section className="screen">
      <h1 className="screen__title">Profilo</h1>
      <div className="stack">
        <Loadable state={profile}>
          {(p) => (
            <section className="card me" aria-label="Il mio profilo">
              <div className="me__avatar" aria-hidden="true">
                {p.display_name.slice(0, 1).toUpperCase()}
              </div>
              <div>
                <h2>{p.display_name}</h2>
                <small>
                  @{p.username} · {email}
                </small>
              </div>
            </section>
          )}
        </Loadable>

        <Loadable state={stats}>
          {(s) => (
            <>
              <StreakCard streak={s.streak} />
              <LevelCard level={s.level} points={s.totals.points} />
              <Totals stats={s} />
              <section className="card" aria-label="Per esercizio">
                <h3>Per esercizio</h3>
                <ul className="ex">
                  {s.by_exercise.map((e) => (
                    <ExerciseRow key={e.exercise} e={e} />
                  ))}
                </ul>
              </section>
              <section className="card" aria-label="Badge">
                <h3>
                  Badge <span className="muted">{s.badges.filter((b) => b.earned_at).length}/{s.badges.length}</span>
                </h3>
                <BadgeGrid badges={s.badges} />
              </section>
            </>
          )}
        </Loadable>

        <Loadable state={recent}>
          {(rows) => (
            <section className="card" aria-label="Ultimi allenamenti">
              <h3>Ultimi allenamenti</h3>
              {rows.length === 0 ? (
                <p className="muted">Nessun allenamento salvato: vai su Allenamento e inizia!</p>
              ) : (
                <ul className="history">
                  {rows.map((w) => (
                    <li key={w.id}>
                      <div>
                        <strong>{labelOf(stats.data, w.exercise)}</strong>
                        <small>
                          {dateFmt.format(new Date(w.created_at))} ·{' '}
                          {w.exercise === 'plank' ? formatDuration(w.seconds) : `${w.valid_reps} valide, ${w.rejected_reps} scartate`}
                        </small>
                      </div>
                      <em>+{w.points}</em>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          )}
        </Loadable>

        <RenameForm current={profile.data?.display_name ?? ''} onDone={profile.reload} />

        <details className="card">
          <summary>Cambia password</summary>
          <NewPasswordForm submitLabel="Cambia password" />
        </details>

        <button type="button" className="btn btn--ghost" onClick={() => setReplay(true)}>
          Rivedi il tutorial
        </button>
        {replay && <Tutorial replay onDone={() => setReplay(false)} />}

        {profile.data && <MyDataCard username={profile.data.username} />}

        <button type="button" className="btn btn--ghost" onClick={() => void onSignOut()}>
          Esci
        </button>
        <LegalLinks />
      </div>
    </section>
  )
}

function labelOf(stats: MyStats | null, exercise: string): string {
  return stats?.by_exercise.find((e) => e.exercise === exercise)?.label ?? exercise
}

function Totals({ stats }: { stats: MyStats }) {
  const t = stats.totals
  // la precisione si calcola solo sulle ripetizioni controllate dalla telecamera
  const valid = t.valid_reps - (t.manual_reps ?? 0)
  const done = valid + t.rejected_reps
  const accuracy = done > 0 ? Math.round((valid / done) * 100) : null
  const items: [string, string | number][] = [
    ['Punti', t.points],
    ['Allenamenti', t.workouts],
    ['Giorni attivi', t.active_days],
    ['Rip. valide', t.valid_reps],
    ['Rip. scartate', t.rejected_reps],
    ['Precisione', accuracy === null ? '–' : `${accuracy}%`],
  ]
  return (
    <section className="card" aria-label="Statistiche">
      <h3>Statistiche</h3>
      <div className="totals">
        {items.map(([label, value]) => (
          <div key={label} className="counter">
            <strong>{value}</strong>
            <span>{label}</span>
          </div>
        ))}
      </div>
    </section>
  )
}

function ExerciseRow({ e }: { e: ExerciseStats }) {
  const done = e.valid_reps + e.rejected_reps
  return (
    <li>
      <div>
        <strong>{e.label}</strong>
        <small>
          {e.workouts === 0
            ? 'Mai provato'
            : e.kind === 'hold'
              ? `${plural(e.workouts, 'allenamento', 'allenamenti')} · record ${formatDuration(e.best_seconds)} · totale ${formatDuration(e.seconds)}`
              : `${plural(e.workouts, 'allenamento', 'allenamenti')} · ${e.valid_reps} valide su ${done} · record ${e.best_reps}`}
        </small>
      </div>
      <em>{e.points} pt</em>
    </li>
  )
}

function RenameForm({ current, onDone }: { current: string; onDone: () => void }) {
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<{ text: string; ok: boolean } | null>(null)

  async function submit(e: FormEvent) {
    e.preventDefault()
    const value = name.trim()
    if (!value || busy) return
    setBusy(true)
    setMsg(null)
    try {
      await updateDisplayName(value)
      setName('')
      setMsg({ text: 'Nome aggiornato.', ok: true })
      onDone()
    } catch (err) {
      setMsg({ text: err instanceof GameApiError ? err.message : 'Non sono riuscito ad aggiornare il nome.', ok: false })
    } finally {
      setBusy(false)
    }
  }

  return (
    <form className="card rename" onSubmit={submit}>
      <h3>Nome visualizzato</h3>
      <div className="friends__add">
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder={current || 'Il tuo nome'} maxLength={40} aria-label="Nuovo nome visualizzato" />
        <button type="submit" className="btn btn--small" disabled={busy || !name.trim()}>
          Salva
        </button>
      </div>
      {msg && <p className={msg.ok ? 'form__ok' : 'form__error'}>{msg.text}</p>}
    </form>
  )
}
