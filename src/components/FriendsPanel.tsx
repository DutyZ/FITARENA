import { useState, type FormEvent } from 'react'
import { GameApiError, listFriends, removeFriend, respondFriendRequest, sendFriendRequest } from '../game/api.ts'
import type { Friend, FriendRequestResult } from '../game/types.ts'
import { useAsync } from '../game/useAsync.ts'
import Loadable from './Loadable.tsx'

const RESULT_TEXT: Record<FriendRequestResult, string> = {
  sent: 'Richiesta inviata! Quando la accetta, comparirà in classifica.',
  accepted: 'Eravate già in attesa l’uno dell’altro: ora siete amici!',
  already_friends: 'Siete già amici.',
  already_sent: 'Hai già inviato una richiesta a questa persona.',
  not_found: 'Nessun utente con questo nome. Controlla di averlo scritto giusto.',
  self: 'Quello sei tu 🙂',
}

/** Aggiungere amici per nome utente, accettare/rifiutare richieste, togliere amici. */
export default function FriendsPanel({ userId, onChanged }: { userId: string; onChanged: () => void }) {
  const friends = useAsync(listFriends, [userId])
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<{ text: string; ok: boolean } | null>(null)

  async function run(action: () => Promise<unknown>) {
    setBusy(true)
    try {
      await action()
      friends.reload()
      onChanged()
    } catch (e) {
      setMessage({ text: e instanceof GameApiError ? e.message : 'Operazione non riuscita.', ok: false })
    } finally {
      setBusy(false)
    }
  }

  async function add(e: FormEvent) {
    e.preventDefault()
    const username = name.trim().replace(/^@/, '')
    if (!username || busy) return
    setMessage(null)
    await run(async () => {
      const result = await sendFriendRequest(username)
      setMessage({ text: RESULT_TEXT[result], ok: result === 'sent' || result === 'accepted' })
      if (result === 'sent' || result === 'accepted') setName('')
    })
  }

  return (
    <section className="card friends" aria-label="Amici">
      <h2>Amici</h2>
      <form className="friends__add" onSubmit={add}>
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Nome utente di un amico"
          aria-label="Nome utente dell'amico"
          autoCapitalize="none"
          autoComplete="off"
          spellCheck={false}
        />
        <button type="submit" className="btn btn--small" disabled={busy || !name.trim()}>
          Aggiungi
        </button>
      </form>
      {message && (
        <p className={message.ok ? 'form__ok' : 'form__error'} role="status">
          {message.text}
        </p>
      )}

      <Loadable state={friends}>
        {(list) => <FriendsList list={list} busy={busy} run={run} />}
      </Loadable>
    </section>
  )
}

function FriendsList({ list, busy, run }: { list: Friend[]; busy: boolean; run: (a: () => Promise<unknown>) => Promise<void> }) {
  if (list.length === 0) return <p className="muted">Ancora nessun amico: aggiungine uno con il suo nome utente.</p>
  return (
    <ul className="friends__list">
      {list.map((f) => (
        <li key={f.friendship_id}>
          <div>
            <strong>{f.display_name}</strong>
            <small>
              @{f.username}
              {f.direction === 'outgoing' && ' · in attesa che accetti'}
              {f.direction === 'incoming' && ' · ti ha inviato una richiesta'}
            </small>
          </div>
          <div className="friends__actions">
            {f.direction === 'incoming' && (
              <>
                <button type="button" className="btn btn--small" disabled={busy} onClick={() => run(() => respondFriendRequest(f.friendship_id, true))}>
                  Accetta
                </button>
                <button type="button" className="btn btn--ghost btn--small" disabled={busy} onClick={() => run(() => respondFriendRequest(f.friendship_id, false))}>
                  Rifiuta
                </button>
              </>
            )}
            {f.direction === 'outgoing' && (
              <button type="button" className="btn btn--ghost btn--small" disabled={busy} onClick={() => run(() => removeFriend(f.friendship_id))}>
                Annulla
              </button>
            )}
            {f.direction === 'friend' && (
              <button type="button" className="btn btn--ghost btn--small" disabled={busy} onClick={() => run(() => removeFriend(f.friendship_id))}>
                Rimuovi
              </button>
            )}
          </div>
        </li>
      ))}
    </ul>
  )
}
