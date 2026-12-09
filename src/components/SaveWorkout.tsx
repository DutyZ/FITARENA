import { useState } from 'react'
import { useAuth } from '../auth/context.ts'
import { EXERCISES, type ExerciseId, type ExerciseState } from '../exercises/index.ts'
import { fetchExerciseRules, GameApiError, submitWorkout } from '../game/api.ts'
import { celebrationsFor } from '../game/celebrations.ts'
import { computePoints, describeRule } from '../game/scoring.ts'
import type { SubmitResult } from '../game/types.ts'
import { useAsync } from '../game/useAsync.ts'
import { toWorkoutPayload } from '../game/workoutPayload.ts'
import CelebrationOverlay from './CelebrationOverlay.tsx'

interface Props {
  exerciseId: ExerciseId
  state: ExerciseState | null
  /** Durata dell'allenamento in secondi (serve per gli esercizi a ripetizioni). */
  getDurationSec: () => number
  /** Chiamata dopo un salvataggio riuscito: azzera i contatori. */
  onSaved: () => void
}

/** Anteprima dei punti, pulsante "Salva" e festa finale (punti, livello, serie, badge nuovi). */
export default function SaveWorkout({ exerciseId, state, getDurationSec, onSaved }: Props) {
  const { user } = useAuth()
  const exercise = EXERCISES[exerciseId]
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [result, setResult] = useState<SubmitResult | null>(null)
  // quante feste (livello, badge) ho già mostrato per questo salvataggio
  const [seen, setSeen] = useState(0)

  const rules = useAsync(() => (user ? fetchExerciseRules() : Promise.resolve([])), [user?.id])
  const rule = rules.data?.find((r) => r.exercise === exerciseId) ?? null

  const payload = toWorkoutPayload(exercise.kind, state, getDurationSec())
  const preview = rule && payload ? computePoints(rule, payload.validReps, payload.seconds) : null

  async function save() {
    if (!payload || saving) return
    setSaving(true)
    setError(null)
    try {
      const r = await submitWorkout(exerciseId, payload.validReps, payload.rejectedReps, payload.seconds)
      setResult(r)
      setSeen(0)
      onSaved()
      if (celebrationsFor(r).length > 0) navigator.vibrate?.([60, 40, 60, 40, 140])
    } catch (e) {
      setError(e instanceof GameApiError ? e.message : 'Salvataggio non riuscito. Riprova.')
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
