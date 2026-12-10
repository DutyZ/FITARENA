import { useRef, useState } from 'react'
import { useAuth } from '../auth/context.ts'
import { EXERCISES, type ExerciseId, type ExerciseState } from '../exercises/index.ts'
import { fetchExerciseRules, fetchManualRules, GameApiError, submitWorkout } from '../game/api.ts'
import { celebrationsFor } from '../game/celebrations.ts'
import { DEFAULT_MANUAL_RULES, previewManualPoints } from '../game/manual.ts'
import { enqueue } from '../game/offlineQueue.ts'
import { computePoints, describeRule } from '../game/scoring.ts'
import type { SubmitResult } from '../game/types.ts'
import { useAsync } from '../game/useAsync.ts'
import { toWorkoutPayload } from '../game/workoutPayload.ts'
import CelebrationOverlay from './CelebrationOverlay.tsx'
import { QUEUE_CHANGED } from './PendingSync.tsx'

interface Props {
  exerciseId: ExerciseId
  state: ExerciseState | null
  /** Durata dell'allenamento in secondi (serve per gli esercizi a ripetizioni). */
  getDurationSec: () => number
  /** Chiamata dopo un salvataggio riuscito: azzera i contatori. */
  onSaved: () => void
  /** Allenamento senza telecamera: i punti sono ridotti e c'è un tetto giornaliero. */
  manual?: boolean
}

/** Anteprima dei punti, pulsante "Salva" e festa finale (punti, livello, serie, badge nuovi). */
export default function SaveWorkout({ exerciseId, state, getDurationSec, onSaved, manual = false }: Props) {
  const { user } = useAuth()
  const exercise = EXERCISES[exerciseId]
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [result, setResult] = useState<SubmitResult | null>(null)
  // quante feste (livello, badge) ho già mostrato per questo salvataggio
  const [seen, setSeen] = useState(0)
  // salvato sul telefono perché non c'era rete
  const [queued, setQueued] = useState(false)
  // lo stesso allenamento riprovato più volte ha sempre lo stesso codice: il database non lo conta due volte
  const attempt = useRef<{ key: string; id: string } | null>(null)

  const rules = useAsync(() => (user ? fetchExerciseRules() : Promise.resolve([])), [user?.id])
  const rule = rules.data?.find((r) => r.exercise === exerciseId) ?? null
  const manualRules = useAsync(() => (user && manual ? fetchManualRules() : Promise.resolve(DEFAULT_MANUAL_RULES)), [user?.id, manual])

  const payload = toWorkoutPayload(exercise.kind, state, getDurationSec())
  const full = rule && payload ? computePoints(rule, payload.validReps, payload.seconds) : null
  const manualPreview = full !== null && manual ? previewManualPoints(full, manualRules.data ?? DEFAULT_MANUAL_RULES) : null
  const preview = manualPreview ? manualPreview.points : full

  async function save() {
    if (!payload || saving) return
    setSaving(true)
    setError(null)
    const key = JSON.stringify([exerciseId, payload, manual])
    if (attempt.current?.key !== key) attempt.current = { key, id: crypto.randomUUID() }
    const clientId = attempt.current.id
    try {
      const r = await submitWorkout(exerciseId, payload.validReps, payload.rejectedReps, payload.seconds, clientId, manual)
      attempt.current = null
      setResult(r)
      setSeen(0)
      onSaved()
      if (celebrationsFor(r).length > 0) navigator.vibrate?.([60, 40, 60, 40, 140])
    } catch (e) {
      if (e instanceof GameApiError && e.code === 'network') {
        // Senza rete: lo tengo sul telefono e lo invio appena si torna online
        const stored = enqueue({ clientId, exercise: exerciseId, ...payload, queuedAt: Date.now(), manual })
        if (stored) {
          attempt.current = null
          setQueued(true)
          onSaved()
          window.dispatchEvent(new Event(QUEUE_CHANGED))
        } else {
          setError('Sei offline e ci sono troppi allenamenti in attesa: aspetta di tornare online.')
        }
      } else {
        setError(e instanceof GameApiError ? e.message : 'Salvataggio non riuscito. Riprova.')
      }
    } finally {
      setSaving(false)
    }
  }

  if (result) {
    const parties = celebrationsFor(result)
    return (
      <>
        {seen < parties.length && (
          <CelebrationOverlay item={parties[seen]} hasNext={seen + 1 < parties.length} onNext={() => setSeen((n) => n + 1)} />
        )}
        <SavedCard result={result} onClose={() => setResult(null)} />
      </>
    )
  }
  if (queued && !payload) {
    return (
      <section className="saved" role="status" aria-label="Allenamento in attesa">
        <p className="saved__line">
          <strong>Allenamento salvato sul telefono.</strong> Non c’è connessione: lo invio da solo appena torna la rete.
        </p>
        <button type="button" className="btn btn--ghost" onClick={() => setQueued(false)}>
          Ok
        </button>
      </section>
    )
  }
  if (!payload) return null

  return (
    <section className="save" aria-label="Salva allenamento">
      {user ? (
        <>
          <p className="save__preview">
            {preview !== null ? (
              <>
                Valgono <strong>{preview} {preview === 1 ? 'punto' : 'punti'}</strong>
              </>
            ) : (
              'Calcolo i punti…'
            )}
            {rule && <small>{describeRule(rule)}</small>}
            {manual && (
              <small>
                Senza telecamera i punti sono ridotti (da {full ?? 0} a {preview ?? 0}), con un limite giornaliero di {(manualRules.data ?? DEFAULT_MANUAL_RULES).dailyCap}.{manualPreview?.capped ? ' Oggi arrivi al limite.' : ''}
              </small>
            )}
          </p>
          {error && (
            <p className="form__error" role="alert">
              {error}
            </p>
          )}
          <button type="button" className="btn" disabled={saving} onClick={save}>
            {saving ? 'Salvo…' : 'Salva allenamento'}
          </button>
          <small className="save__hint">Se cambi schermata senza salvare, l’allenamento va perso.</small>
        </>
      ) : (
        <p className="save__preview">Per salvare l’allenamento e salire in classifica serve un account (vedi docs/SUPABASE.md).</p>
      )}
    </section>
  )
}

function SavedCard({ result, onClose }: { result: SubmitResult; onClose: () => void }) {
  const { level } = result
  return (
    <section className="saved" role="status" aria-label="Allenamento salvato">
      <p className="saved__points">
        +{result.points} <span>{result.points === 1 ? 'punto' : 'punti'}</span>
      </p>
      {result.manual && (
        <p className="saved__line">
          Registrato senza telecamera: punti ridotti.{result.capped ? ' Hai raggiunto il limite di oggi: con la telecamera puoi continuare.' : ''}
        </p>
      )}
      <p className="saved__line">
        Totale <strong>{result.total_points}</strong> · Livello {level.level} <strong>{level.name}</strong>
      </p>
      {result.leveled_up && <p className="saved__up">🎉 Sei salito di livello: {level.name}!</p>}
      {result.streak.current > 0 && (
        <p className="saved__line">
          🔥 Serie: <strong>{result.streak.current}</strong> {result.streak.current === 1 ? 'giorno' : 'giorni'}
        </p>
      )}
      {result.new_badges.length > 0 && (
        <ul className="saved__badges">
          {result.new_badges.map((b) => (
            <li key={b.code}>
              <span aria-hidden="true">{b.icon}</span>
              <div>
                <strong>Nuovo badge: {b.name}</strong>
                <small>{b.description}</small>
              </div>
            </li>
          ))}
        </ul>
      )}
      <button type="button" className="btn btn--ghost" onClick={onClose}>
        Ok
      </button>
    </section>
  )
}
