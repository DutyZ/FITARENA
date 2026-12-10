import { useState, type FormEvent } from 'react'
import { EXERCISE_LIST } from '../exercises/index.ts'
import { createChallenge, GameApiError, leaveChallenge, listChallenges, listFriends, respondChallenge } from '../game/api.ts'
import { leaders, remainingText, scoreText, standing } from '../game/challenges.ts'
import type { Challenge } from '../game/types.ts'
import { useAsync } from '../game/useAsync.ts'
import Loadable from './Loadable.tsx'

const DURATIONS = [3, 7, 14]

/** Sfide tra amici: elenco con classifica di ognuna, inviti da accettare e creazione di una nuova. */
export default function ChallengesView({ userId }: { userId: string }) {
  const challenges = useAsync(listChallenges, [userId])
  const [creating, setCreating] = useState(false)

  return (
    <div className="stack">
      {creating ? (
        <NewChallengeForm
          onDone={() => {
            setCreating(false)
            challenges.reload()
          }}
          onCancel={() => setCreating(false)}
        />
      ) : (
        <button type="button" className="btn" onClick={() => setCreating(true)}>
          Lancia una sfida
        </button>
      )}

      <Loadable state={challenges}>
        {(list) =>
          list.length === 0 ? (
            <p className="muted">Nessuna sfida per ora. Sfida un amico: chi fa più ripetizioni (o punti) in pochi giorni vince.</p>
          ) : (
            <>
              {list.map((c) => (
                <ChallengeCard key={c.id} challenge={c} userId={userId} onChanged={challenges.reload} />
              ))}
            </>
          )
        }
      </Loadable>
    </div>
  )
}

function ChallengeCard({ challenge: c, userId, onChanged }: { challenge: Challenge; userId: string; onChanged: () => void }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const me = standing(c, userId)
  const top = leaders(c)

  async function run(action: () => Promise<unknown>) {
    if (busy) return
    setBusy(true)
    setError(null)
    try {
      await action()
      onChanged()
    } catch (e) {
      setError(e instanceof GameApiError ? e.message : 'Operazione non riuscita. Riprova.')
    } finally {
      setBusy(false)
    }
  }

  const invited = c.my_status === 'invited'
  return (
    <section className={'card challenge' + (c.finished ? ' challenge--done' : '')} aria-label={`Sfida: ${c.label}`}>
      <header>
        <h3>{c.label}</h3>
        <small>
          {c.metric === 'points' ? 'Vince chi fa più punti' : c.metric === 'seconds' ? 'Vince chi tiene di più' : 'Vince chi fa più ripetizioni valide'} · {remainingText(c.ends_at)}
        </small>
      </header>

      {invited ? (
        <>
          <p>
            <b>{c.creator}</b> ti ha sfidato! Partecipano: {c.members.map((m) => m.display_name).join(', ')}.
          </p>
          <div className="btn-row btn-row--even">
            <button type="button" className="btn" disabled={busy} onClick={() => void run(() => respondChallenge(c.id, true))}>
              Accetto
            </button>
            <button type="button" className="btn btn--ghost" disabled={busy} onClick={() => void run(() => respondChallenge(c.id, false))}>
              No, grazie
            </button>
          </div>
        </>
      ) : (
        <>
          <ol className="challenge__board">
            {c.members.map((m, i) => (
              <li key={m.user_id} className={m.user_id === userId ? 'challenge__me' : undefined}>
                <span className="challenge__rank">{m.status === 'invited' ? '…' : i + 1}</span>
                <span className="challenge__name">
                  {m.display_name}
                  {m.status === 'invited' && <small> · invitato</small>}
                </span>
                <strong>{m.status === 'invited' ? '' : scoreText(c.metric, m.score)}</strong>
              </li>
            ))}
          </ol>
          <p className="muted">
            {c.finished
              ? top.length > 0
                ? `Finita: ha vinto ${top.join(' e ')}!`
                : 'Finita senza vincitori.'
              : me && me.rank === 1 && top.length === 1
                ? 'Sei in testa! Non mollare.'
                : me && me.behind > 0
                  ? `Sei ${me.rank}º: ti mancano ${scoreText(c.metric, me.behind)} per la vetta.`
                  : 'Allenati per passare in testa.'}
          </p>
          <button type="button" className="btn btn--ghost btn--small" disabled={busy} onClick={() => void run(() => leaveChallenge(c.id))}>
            {c.is_creator ? 'Annulla la sfida' : 'Esci dalla sfida'}
          </button>
        </>
      )}
      {error && <p className="form__error">{error}</p>}
    </section>
  )
}

function NewChallengeForm({ onDone, onCancel }: { onDone: () => void; onCancel: () => void }) {
  const friends = useAsync(listFriends, [])
  const [exercise, setExercise] = useState<string>('')
  const [days, setDays] = useState(7)
  const [picked, setPicked] = useState<string[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const accepted = (friends.data ?? []).filter((f) => f.status === 'accepted')
  const toggle = (username: string) => setPicked((p) => (p.includes(username) ? p.filter((u) => u !== username) : [...p, username]))

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (busy) return
    if (picked.length === 0) {
      setError('Scegli almeno un amico da sfidare.')
      return
    }
    setBusy(true)
    setError(null)
    try {
      await createChallenge(exercise || null, days, picked)
      onDone()
    } catch (err) {
      setError(err instanceof GameApiError ? err.message : 'Non sono riuscito a creare la sfida.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <form className="form card" onSubmit={submit}>
      <h3>Nuova sfida</h3>
      <label className="field">
        <span>Su cosa?</span>
        <select value={exercise} onChange={(e) => setExercise(e.target.value)}>
          <option value="">Tutti gli esercizi (punti)</option>
          {EXERCISE_LIST.map((ex) => (
            <option key={ex.id} value={ex.id}>
              {ex.label} ({ex.kind === 'hold' ? 'chi tiene di più' : 'ripetizioni valide'})
            </option>
          ))}
        </select>
      </label>
      <div className="field">
        <span>Quanto dura?</span>
        <div className="seg seg--small" role="radiogroup" aria-label="Durata">
          {DURATIONS.map((d) => (
            <button key={d} type="button" role="radio" aria-checked={d === days} className={'seg__item' + (d === days ? ' seg__item--active' : '')} onClick={() => setDays(d)}>
              {d} giorni
            </button>
          ))}
        </div>
      </div>
      <div className="field">
        <span>Chi sfidi?</span>
        <Loadable state={friends}>
          {() =>
            accepted.length === 0 ? (
              <p className="muted">Non hai ancora amici: aggiungili da Classifica → Amici (o dalla classifica).</p>
            ) : (
              <ul className="challenge__friends">
                {accepted.map((f) => (
                  <li key={f.user_id}>
                    <label>
                      <input type="checkbox" checked={picked.includes(f.username)} onChange={() => toggle(f.username)} />
                      <span>
                        {f.display_name} <small>@{f.username}</small>
                      </span>
                    </label>
                  </li>
                ))}
              </ul>
            )
          }
        </Loadable>
      </div>
      {error && (
        <p className="form__error" role="alert">
          {error}
        </p>
      )}
      <div className="btn-row btn-row--even">
        <button type="submit" className="btn" disabled={busy}>
          {busy ? 'Un attimo…' : 'Lancia'}
        </button>
        <button type="button" className="btn btn--ghost" onClick={onCancel}>
          Annulla
        </button>
      </div>
    </form>
  )
}
