import { useState, type FormEvent } from 'react'
import { GameApiError } from '../game/api.ts'
import { saveBody, type SavedBody } from '../plan/api.ts'
import {
  DEFAULT_CHEAT_EXTRA_KCAL,
  validateBodyProfile,
  type Activity,
  type BodyProfile,
  type FitnessLevel,
  type Pace,
  type ProfileErrors,
  type Sex,
} from '../plan/body.ts'

const ACTIVITY_OPTIONS: { value: Activity; label: string }[] = [
  { value: 'sedentary', label: 'Sedentario (scrivania, poco movimento)' },
  { value: 'light', label: 'Leggero (cammini un po’ ogni giorno)' },
  { value: 'moderate', label: 'Attivo (sei spesso in piedi o in movimento)' },
  { value: 'active', label: 'Molto attivo (lavoro fisico)' },
]
const LEVEL_OPTIONS: { value: FitnessLevel; label: string }[] = [
  { value: 'beginner', label: 'Principiante' },
  { value: 'intermediate', label: 'Intermedio' },
  { value: 'advanced', label: 'Avanzato' },
]
const PACE_OPTIONS: { value: Pace; label: string }[] = [
  { value: 'gentle', label: 'Dolce' },
  { value: 'normal', label: 'Normale' },
  { value: 'fast', label: 'Veloce' },
]

/** Valori come testo mentre si scrive; si convertono in numeri solo all'invio. */
interface Draft {
  sex: Sex
  age: string
  heightCm: string
  weightKg: string
  targetWeightKg: string
  activity: Activity
  level: FitnessLevel
  workoutDays: number
  exercisesPerSession: number
  pace: Pace
  cheatMealsPerWeek: number
  cheatExtraKcal: string
}

const num = (s: string) => (s.trim() === '' ? NaN : Number(s.replace(',', '.')))

function toDraft(p: BodyProfile | null): Draft {
  return {
    sex: p?.sex ?? 'male',
    age: p ? String(p.age) : '',
    heightCm: p ? String(p.heightCm) : '',
    weightKg: p ? String(p.weightKg) : '',
    targetWeightKg: p ? String(p.targetWeightKg) : '',
    activity: p?.activity ?? 'light',
    level: p?.level ?? 'beginner',
    workoutDays: p?.workoutDays ?? 3,
    exercisesPerSession: p?.exercisesPerSession ?? 4,
    pace: p?.pace ?? 'normal',
    cheatMealsPerWeek: p?.cheatMealsPerWeek ?? 0,
    cheatExtraKcal: String(p?.cheatExtraKcal ?? DEFAULT_CHEAT_EXTRA_KCAL),
  }
}

function toProfile(d: Draft): BodyProfile {
  return {
    sex: d.sex,
    age: num(d.age),
    heightCm: num(d.heightCm),
    weightKg: num(d.weightKg),
    targetWeightKg: num(d.targetWeightKg),
    activity: d.activity,
    level: d.level,
    workoutDays: d.workoutDays,
    exercisesPerSession: d.exercisesPerSession,
    pace: d.pace,
    cheatMealsPerWeek: d.cheatMealsPerWeek,
    cheatExtraKcal: num(d.cheatExtraKcal),
  }
}

function Choice<T extends string | number>({ label, value, options, onChange }: { label: string; value: T; options: { value: T; label: string }[]; onChange: (v: T) => void }) {
  return (
    <div className="field">
      <span>{label}</span>
      <div className="seg seg--small" role="radiogroup" aria-label={label}>
        {options.map((o) => (
          <button
            key={String(o.value)}
            type="button"
            role="radio"
            aria-checked={o.value === value}
            className={'seg__item' + (o.value === value ? ' seg__item--active' : '')}
            onClick={() => onChange(o.value)}
          >
            {o.label}
          </button>
        ))}
      </div>
    </div>
  )
}

function NumberField({ label, unit, value, onChange, error, hint }: { label: string; unit: string; value: string; onChange: (v: string) => void; error?: string; hint?: string }) {
  return (
    <label className="field">
      <span>
        {label} <em className="field__unit">({unit})</em>
      </span>
      <input value={value} onChange={(e) => onChange(e.target.value)} inputMode="decimal" autoComplete="off" aria-invalid={error ? true : undefined} />
      {error ? <small className="field__error">{error}</small> : hint ? <small>{hint}</small> : null}
    </label>
  )
}

/** Dati fisici e obiettivo: da qui nascono scheda e calorie. */
export default function BodyForm({ initial, onSaved, onCancel }: { initial: BodyProfile | null; onSaved: (b: SavedBody) => void; onCancel?: () => void }) {
  const [draft, setDraft] = useState<Draft>(() => toDraft(initial))
  const [errors, setErrors] = useState<ProfileErrors>({})
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState<string | null>(null)

  const set = <K extends keyof Draft>(key: K, value: Draft[K]) => setDraft((d) => ({ ...d, [key]: value }))

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (busy) return
    const profile = toProfile(draft)
    const found = validateBodyProfile(profile)
    setErrors(found)
    setFailure(null)
    if (Object.keys(found).length > 0) return
    setBusy(true)
    try {
      onSaved(await saveBody(profile))
    } catch (err) {
      setFailure(err instanceof GameApiError ? err.message : 'Non sono riuscito a salvare. Riprova.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <form className="form card" onSubmit={submit} noValidate>
      <h2>{initial ? 'I tuoi dati' : 'Crea il tuo piano'}</h2>
      {!initial && <p className="muted">Inserisci i tuoi dati: l’app ti prepara la scheda di allenamento e le calorie per arrivare al tuo obiettivo. Restano privati: gli amici non li vedono.</p>}

      <Choice
        label="Sesso"
        value={draft.sex}
        options={[
          { value: 'male', label: 'Uomo' },
          { value: 'female', label: 'Donna' },
        ]}
        onChange={(v) => set('sex', v)}
      />
      <div className="form__row">
        <NumberField label="Età" unit="anni" value={draft.age} onChange={(v) => set('age', v)} error={errors.age} />
        <NumberField label="Altezza" unit="cm" value={draft.heightCm} onChange={(v) => set('heightCm', v)} error={errors.heightCm} />
      </div>
      <div className="form__row">
        <NumberField label="Peso" unit="kg" value={draft.weightKg} onChange={(v) => set('weightKg', v)} error={errors.weightKg} />
        <NumberField label="Obiettivo" unit="kg" value={draft.targetWeightKg} onChange={(v) => set('targetWeightKg', v)} error={errors.targetWeightKg} hint="Il peso che vuoi raggiungere" />
      </div>

      <label className="field">
        <span>Com’è la tua giornata?</span>
        <select value={draft.activity} onChange={(e) => set('activity', e.target.value as Activity)}>
          {ACTIVITY_OPTIONS.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      </label>

      <Choice label="Il tuo livello" value={draft.level} options={LEVEL_OPTIONS} onChange={(v) => set('level', v)} />
      <Choice
        label="Allenamenti a settimana"
        value={draft.workoutDays}
        options={[1, 2, 3, 4, 5, 6].map((n) => ({ value: n, label: String(n) }))}
        onChange={(v) => set('workoutDays', v)}
      />
      <Choice
        label="Esercizi per allenamento"
        value={draft.exercisesPerSession}
        options={[3, 4, 5, 6].map((n) => ({ value: n, label: String(n) }))}
        onChange={(v) => set('exercisesPerSession', v)}
      />
      <p className="muted">Anche se sei all’inizio puoi sceglierne di più: gli allenamenti durano di più ma lavori tutto il corpo. La scheda si rinnova da sola ogni 2 settimane, con varianti più difficili.</p>
      <Choice label="Ritmo verso l’obiettivo" value={draft.pace} options={PACE_OPTIONS} onChange={(v) => set('pace', v)} />

      <Choice
        label="Sgarri a settimana"
        value={draft.cheatMealsPerWeek}
        options={[0, 1, 2, 3, 4].map((n) => ({ value: n, label: String(n) }))}
        onChange={(v) => set('cheatMealsPerWeek', v)}
      />
      {draft.cheatMealsPerWeek > 0 && (
        <NumberField
          label="Calorie in più per sgarro"
          unit="kcal"
          value={draft.cheatExtraKcal}
          onChange={(v) => set('cheatExtraKcal', v)}
          error={errors.cheatExtraKcal}
          hint="Quanto mangi in più di un pasto normale (una pizza è circa 600-800)"
        />
      )}

      {failure && (
        <p className="form__error" role="alert">
          {failure}
        </p>
      )}
      <p className="muted">Sono stime orientative e non sostituiscono il parere di un medico o di un nutrizionista.</p>

      <div className="btn-row btn-row--even">
        <button type="submit" className="btn" disabled={busy}>
          {busy ? 'Salvo…' : initial ? 'Salva' : 'Crea il mio piano'}
        </button>
        {onCancel && (
          <button type="button" className="btn btn--ghost" onClick={onCancel}>
            Annulla
          </button>
        )}
      </div>
    </form>
  )
}
