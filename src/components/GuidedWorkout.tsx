import { useEffect, useMemo, useRef, useState } from 'react'
import { useAuth } from '../auth/context.ts'
import { CATALOG, CATEGORY_LABEL, type Category } from '../coach/catalogAccess.ts'
import {
  buildTimeline,
  currentRep,
  describeDuration,
  POSITION_CHOICES,
  progressAt,
  REST_CHOICES,
  segmentIndexAt,
  TEMPO_LABEL,
  totalSets,
  whereAt,
  type CoachItem,
  type CoachOptions,
  type SegmentKind,
  type Tempo,
  type Timeline,
} from '../coach/plan.ts'
import { amountRange, itemFromCatalog, itemFromPlan, loadOptions, saveOptions, starterItems, swapExercise, workoutsToSave, type WorkoutToSave } from '../coach/results.ts'
import { useCoach } from '../coach/useCoach.ts'
import { useWakeLock } from '../coach/wakeLock.ts'
import { fetchExerciseRules, fetchManualRules, GameApiError, submitWorkout } from '../game/api.ts'
import { celebrationsFor, type Celebration } from '../game/celebrations.ts'
import { DEFAULT_MANUAL_RULES, manualPoints } from '../game/manual.ts'
import { enqueue } from '../game/offlineQueue.ts'
import { computePoints } from '../game/scoring.ts'
import type { SubmitResult } from '../game/types.ts'
import { useAsync } from '../game/useAsync.ts'
import { setVoiceEnabled, speechSupported, stopSpeaking, unlockSpeech, voiceEnabled } from '../pose/speech.ts'
import { fetchBody } from '../plan/api.ts'
import { buildWorkoutPlan, planPosition, sessionForToday } from '../plan/workoutPlan.ts'
import CelebrationOverlay from './CelebrationOverlay.tsx'
import ExerciseDemo from './ExerciseDemo.tsx'
import { QUEUE_CHANGED } from './PendingSync.tsx'

/**
 * Allenamento guidato: scegli gli esercizi (o usa la scheda di oggi), premi "Inizia" e l'app ti segue a voce:
 * ti fa posizionare, fa il 3-2-1, conta le ripetizioni al ritmo scelto, ti dice quando riposare e quando ripartire.
 */
export default function GuidedWorkout() {
  const [timeline, setTimeline] = useState<Timeline | null>(null)
  if (timeline) return <GuidedRun timeline={timeline} onExit={() => setTimeline(null)} />
  return <GuidedSetup onStart={(tl) => setTimeline(tl)} />
}

// ───────────────────────── Preparazione ─────────────────────────

const TEMPOS: Tempo[] = ['slow', 'normal', 'fast']
const CATEGORIES: Category[] = ['push', 'legs', 'core', 'back']

function Chips<T extends string | number>({ label, value, choices, show, onChange }: { label: string; value: T; choices: readonly T[]; show: (v: T) => string; onChange: (v: T) => void }) {
  return (
    <div className="coach__opt">
      <span className="coach__opt-label">{label}</span>
      <div className="seg seg--small" role="radiogroup" aria-label={label}>
        {choices.map((c) => (
          <button key={String(c)} type="button" role="radio" aria-checked={value === c} className={'seg__item' + (value === c ? ' seg__item--active' : '')} onClick={() => onChange(c)}>
            {show(c)}
          </button>
        ))}
      </div>
    </div>
  )
}

function Stepper({ label, value, min, max, step, unit, onChange }: { label: string; value: number; min: number; max: number; step: number; unit?: string; onChange: (v: number) => void }) {
  return (
    <div className="coach__stepper" role="group" aria-label={label}>
      <span>{label}</span>
      <button type="button" className="btn btn--ghost btn--small" aria-label={`${label}: meno`} disabled={value <= min} onClick={() => onChange(Math.max(min, value - step))}>
        −
      </button>
      <strong>
        {value}
        {unit ?? ''}
      </strong>
      <button type="button" className="btn btn--ghost btn--small" aria-label={`${label}: di più`} disabled={value >= max} onClick={() => onChange(Math.min(max, value + step))}>
        +
      </button>
    </div>
  )
}

function GuidedSetup({ onStart }: { onStart: (tl: Timeline) => void }) {
  const { user } = useAuth()
  const body = useAsync(() => (user ? fetchBody() : Promise.resolve({ body: null })), [user?.id])
  const saved = body.data?.body ?? null
  const level = saved?.profile.level ?? 'beginner'
  // L'ora si legge una volta all'apertura (non a ogni disegno dello schermo)
  const [now] = useState(() => new Date())

  // la seduta della scheda: quella di oggi o, nei giorni di riposo, la prossima
  const planned = useMemo(() => {
    if (!saved) return null
    const pos = planPosition(saved.planStartedAt, now)
    const plan = buildWorkoutPlan(saved.profile, pos.block, pos.weekInBlock)
    const { today, next } = sessionForToday(plan, (now.getDay() + 6) % 7)
    const day = today ?? next
    return day ? { name: day.name, isToday: today !== null, items: day.items.map(itemFromPlan) } : null
  }, [saved, now])

  // null = non ho toccato la lista: vale la scheda (o gli esercizi di base)
  const [custom, setCustom] = useState<CoachItem[] | null>(null)
  const [options, setOptions] = useState<CoachOptions>(() => loadOptions())
  const items = custom ?? planned?.items ?? starterItems(level)
  const edit = (next: CoachItem[]) => setCustom(next)

  const timeline = useMemo(() => buildTimeline(items, options), [items, options])
  const setOption = <K extends keyof CoachOptions>(key: K, value: CoachOptions[K]) => setOptions((o) => ({ ...o, [key]: value }))

  function start() {
    if (items.length === 0) return
    saveOptions(options)
    // Safari su iPhone fa parlare l'app solo se la voce parte da un tocco dell'utente
    unlockSpeech()
    onStart(timeline)
  }

  return (
    <div className="stack">
      <section className="card coach" aria-label="Allenamento guidato">
        <h3>Allenamento guidato</h3>
        <p className="muted">Ti seguo io a voce: ti dico quando metterti in posizione, faccio il 3, 2, 1, conto le ripetizioni, ti faccio riposare e ripartire. Tu pensi solo a muoverti.</p>

        {planned && (
          <p className="coach__source">
            {custom === null ? (
              <>
                Uso la scheda di {planned.isToday ? 'oggi' : 'prossima seduta'}: <strong>{planned.name}</strong>.
              </>
            ) : (
              <button type="button" className="btn btn--ghost btn--small" onClick={() => setCustom(null)}>
                Torna alla scheda ({planned.isToday ? 'oggi' : 'prossima seduta'})
              </button>
            )}
          </p>
        )}

        <ul className="coach__list" aria-label="Esercizi">
          {items.map((item, i) => (
            <li key={`${item.exercise}-${i}`} className="coach__row">
              <div className="coach__row-head">
                <select value={item.exercise} aria-label={`Esercizio ${i + 1}`} onChange={(e) => edit(items.map((x, j) => (j === i ? swapExercise(x, e.target.value, level) : x)))}>
                  {CATEGORIES.map((c) => (
                    <optgroup key={c} label={CATEGORY_LABEL[c]}>
                      {CATALOG.filter((e) => e.category === c).map((e) => (
                        <option key={e.id} value={e.id}>
                          {e.label}
                        </option>
                      ))}
                    </optgroup>
                  ))}
                </select>
                <button type="button" className="btn btn--ghost btn--small" aria-label={`Togli ${item.label}`} onClick={() => edit(items.filter((_, j) => j !== i))}>
                  Togli
                </button>
              </div>
              <div className="coach__row-body">
                <Stepper label="Serie" value={item.sets} min={1} max={8} step={1} onChange={(v) => edit(items.map((x, j) => (j === i ? { ...x, sets: v } : x)))} />
                <Stepper
                  label={item.kind === 'hold' ? 'Secondi' : 'Ripetizioni'}
                  value={item.amount}
                  {...amountRange(item)}
                  onChange={(v) => edit(items.map((x, j) => (j === i ? { ...x, amount: v } : x)))}
                />
              </div>
              <small className="muted">
                {item.perSide ? 'Per lato · ' : ''}
                {item.trackAs ? 'Dà punti' : 'Senza punti (non so contarlo per il gioco)'}
              </small>
            </li>
          ))}
        </ul>
        {items.length < 8 && (
          <button
            type="button"
            className="btn btn--ghost btn--small"
            onClick={() => edit([...items, itemFromCatalog(CATALOG.find((e) => !items.some((x) => x.exercise === e.id))?.id ?? 'pushup', level)])}
          >
            Aggiungi esercizio
          </button>
        )}
      </section>

      <section className="card coach" aria-label="Opzioni">
        <h3>Ritmo e recuperi</h3>
        <Chips label="Velocità delle ripetizioni" value={options.tempo} choices={TEMPOS} show={(t) => TEMPO_LABEL[t]} onChange={(v) => setOption('tempo', v)} />
        <Chips label="Pausa tra le serie" value={options.restSeconds} choices={REST_CHOICES} show={(s) => `${s} s`} onChange={(v) => setOption('restSeconds', v)} />
        <Chips label="Tempo per posizionarti" value={options.positionSeconds} choices={POSITION_CHOICES} show={(s) => `${s} s`} onChange={(v) => setOption('positionSeconds', v)} />
        <p className="muted coach__hint">Più recupero se vuoi riprendere fiato, meno se vuoi tenere alto il battito. Il ritmo lento è più duro per i muscoli.</p>
        {!speechSupported() && <p className="notice">Questo telefono non ha la voce: seguirai il conto sullo schermo.</p>}
        <p className="muted coach__hint">Tieni il telefono dove lo vedi e col volume alzato. Lo schermo resta acceso durante l’allenamento. Senza telecamera i punti valgono meno (vedi “Senza telecamera”).</p>
      </section>

      <section className="card coach coach__go" aria-label="Inizio">
        <p className="coach__summary">
          <strong>{items.length}</strong> {items.length === 1 ? 'esercizio' : 'esercizi'} · <strong>{totalSets(items)}</strong> serie · durata <strong>{describeDuration(timeline.total)}</strong>
        </p>
        <button type="button" className="btn" disabled={items.length === 0} onClick={start}>
          Inizia allenamento
        </button>
      </section>
    </div>
  )
}

// ───────────────────────── Durante l'allenamento ─────────────────────────

const PHASE_LABEL: Record<SegmentKind, string> = {
  prepare: 'Posizionati',
  ready: 'In posizione',
  countdown: 'Pronti…',
  work: 'Vai!',
  switch: 'Cambia lato',
  rest: 'Pausa',
}

const SIDE_NAME = ['destro', 'sinistro']

function GuidedRun({ timeline, onExit }: { timeline: Timeline; onExit: () => void }) {
  const coach = useCoach(timeline)
  useWakeLock(!coach.finished)
  const [voice, setVoice] = useState(voiceEnabled)
  const [confirmStop, setConfirmStop] = useState(false)

  const where = whereAt(timeline, coach.t)
  const index = segmentIndexAt(timeline, coach.t)

  // un piccolo colpo di vibrazione a ogni cambio di fase (più deciso al "Vai")
  useEffect(() => {
    if (index < 0 || coach.paused) return
    navigator.vibrate?.(timeline.segments[index].kind === 'work' ? 120 : 30)
  }, [index, coach.paused, timeline])

  if (coach.finished || !where) {
    return <GuidedSummary timeline={timeline} t={coach.t} completed={coach.t >= timeline.total} onExit={onExit} />
  }

  const { segment, item } = where
  const remaining = Math.max(0, Math.ceil(segment.start + segment.duration - coach.t - 1e-6))
  const isReps = segment.kind === 'work' && item.kind === 'reps'
  const rep = currentRep(segment, coach.t)
  const big = isReps ? rep : remaining
  // durante la pausa tra due esercizi mostro già il prossimo
  const next = segment.kind === 'rest' && segment.exerciseEnd ? timeline.items[segment.item + 1] : undefined
  const shown = next ?? item
  const itemNumber = (next ? segment.item + 1 : segment.item) + 1
  const sets = shown.sets
  const setNumber = next ? 1 : segment.set
  const minutesLeft = Math.max(1, Math.ceil((timeline.total - coach.t) / 60))

  const skipLabel = segment.kind === 'prepare' || segment.kind === 'ready' ? 'Sono pronto' : segment.kind === 'rest' || segment.kind === 'switch' ? 'Salta la pausa' : segment.kind === 'work' ? 'Salta serie' : null

  return (
    <section className={'card coach coach__run coach__run--' + segment.kind} aria-label="Allenamento in corso">
      <header className="coach__head">
        <small>
          Esercizio {itemNumber} di {timeline.items.length}
        </small>
        <h3>{shown.label}</h3>
        <small>
          Serie {setNumber} di {sets}
          {shown.perSide && segment.kind !== 'rest' && segment.kind !== 'prepare' ? ` · lato ${SIDE_NAME[segment.side]}` : shown.perSide ? ' · per lato' : ''}
        </small>
      </header>

      <div className="coach__phase" role="timer" aria-live="off">
        <p className="coach__label">{coach.paused ? 'In pausa' : segment.kind === 'work' && isReps ? 'Ripetizioni' : PHASE_LABEL[segment.kind]}</p>
        <p className="coach__big" key={segment.kind === 'work' && isReps ? `rep-${rep}` : `${segment.kind}-${big}`}>
          {segment.kind === 'work' && isReps && rep === 0 ? 'Vai' : big}
        </p>
        <p className="coach__sub">
          {isReps ? `di ${item.amount}` : segment.kind === 'work' ? 'secondi alla fine' : segment.kind === 'rest' || segment.kind === 'prepare' || segment.kind === 'ready' || segment.kind === 'switch' ? 'secondi' : ''}
        </p>
        {segment.kind === 'rest' && <p className="coach__next">{next ? `Poi: ${next.label}` : `Poi: serie ${segment.set + 1} di ${item.sets}`}</p>}
      </div>

      <ExerciseDemo exerciseId={shown.exercise} title={shown.label} compact />

      <div className="coach__bar" role="progressbar" aria-label="Avanzamento" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round((coach.t / timeline.total) * 100)}>
        <span style={{ width: `${Math.min(100, (coach.t / timeline.total) * 100)}%` }} />
      </div>
      <small className="muted">Mancano circa {minutesLeft} {minutesLeft === 1 ? 'minuto' : 'minuti'}</small>

      <div className="btn-row btn-row--even">
        <button type="button" className="btn" onClick={coach.paused ? coach.resume : coach.pause}>
          {coach.paused ? 'Riprendi' : 'Pausa'}
        </button>
        {skipLabel && (
          <button type="button" className="btn btn--ghost" onClick={coach.skip} disabled={coach.paused}>
            {skipLabel}
          </button>
        )}
      </div>

      <div className="btn-row">
        {speechSupported() && (
          <button
            type="button"
            className="btn btn--ghost btn--small"
            aria-pressed={voice}
            onClick={() => {
              setVoice(!voice)
              setVoiceEnabled(!voice)
            }}
          >
            Voce: {voice ? 'sì' : 'no'}
          </button>
        )}
        {confirmStop ? (
          <>
            <button type="button" className="btn btn--small" onClick={coach.stop}>
              Sì, termina
            </button>
            <button type="button" className="btn btn--ghost btn--small" onClick={() => setConfirmStop(false)}>
              Continua
            </button>
          </>
        ) : (
          <button type="button" className="btn btn--ghost btn--small" onClick={() => setConfirmStop(true)}>
            Termina
          </button>
        )}
      </div>
    </section>
  )
}

// ───────────────────────── Fine: riepilogo e salvataggio ─────────────────────────

function GuidedSummary({ timeline, t, completed, onExit }: { timeline: Timeline; t: number; completed: boolean; onExit: () => void }) {
  const done = useMemo(() => progressAt(timeline, t), [timeline, t])
  const toSave = useMemo(() => workoutsToSave(timeline.items, done), [timeline.items, done])

  // il riepilogo non deve far parlare ancora l'app
  useEffect(() => stopSpeaking, [])

  const anything = done.some((d) => d.reps > 0 || d.seconds > 0)

  return (
    <section className="card coach" aria-label="Riepilogo allenamento">
      <h3>{completed ? 'Allenamento completato! 🎉' : 'Allenamento terminato'}</h3>
      {anything ? (
        <ul className="coach__done">
          {timeline.items.map((item, i) => {
            const d = done[i]
            if (d.reps === 0 && d.seconds === 0) return null
            return (
              <li key={`${item.exercise}-${i}`}>
                <strong>{item.label}</strong>
                <span>
                  {d.sets}/{item.sets} serie · {item.kind === 'hold' ? `${d.seconds} s` : `${d.reps} ${d.reps === 1 ? 'ripetizione' : 'ripetizioni'}`}
                </span>
              </li>
            )
          })}
        </ul>
      ) : (
        <p className="muted">Non hai fatto nessuna serie.</p>
      )}
      {toSave.length > 0 && <GuidedSave workouts={toSave} onDone={onExit} />}
      {toSave.length === 0 && (
        <button type="button" className="btn" onClick={onExit}>
          Chiudi
        </button>
      )}
    </section>
  )
}

/** Salva gli esercizi fatti (uno alla volta, come allenamenti senza telecamera) e mostra punti e feste. */
function GuidedSave({ workouts, onDone }: { workouts: WorkoutToSave[]; onDone: () => void }) {
  const { user } = useAuth()
  const rules = useAsync(() => (user ? fetchExerciseRules() : Promise.resolve([])), [user?.id])
  const manualRules = useAsync(() => (user ? fetchManualRules() : Promise.resolve(DEFAULT_MANUAL_RULES)), [user?.id])
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [results, setResults] = useState<SubmitResult[]>([])
  const [capped, setCapped] = useState(false)
  const [queued, setQueued] = useState(false)
  const [finished, setFinished] = useState(false)
  const [parties, setParties] = useState<Celebration[]>([])
  const [seen, setSeen] = useState(0)
  // lo stesso allenamento riprovato ha sempre lo stesso codice: il database non lo conta due volte
  const ids = useRef(new Map<string, string>())
  const doneKeys = useRef(new Set<string>())

  const mr = manualRules.data ?? DEFAULT_MANUAL_RULES
  // anteprima: punti ridotti, con il tetto giornaliero che si consuma a ogni esercizio
  let room = mr.dailyCap
  let preview = 0
  if (rules.data) {
    for (const w of workouts) {
      const rule = rules.data.find((r) => r.exercise === w.exercise)
      if (!rule) continue
      const pts = Math.min(manualPoints(computePoints(rule, w.validReps, w.seconds), mr.percent), Math.max(0, room))
      preview += pts
      room -= pts
    }
  }

  async function save() {
    if (saving) return
    setSaving(true)
    setError(null)
    const collected: SubmitResult[] = [...results]
    const newParties: Celebration[] = [...parties]
    let hitCap = capped
    let offline = queued
    try {
      for (const w of workouts) {
        if (doneKeys.current.has(w.exercise)) continue
        let clientId = ids.current.get(w.exercise)
        if (!clientId) {
          clientId = crypto.randomUUID()
          ids.current.set(w.exercise, clientId)
        }
        try {
          const r = await submitWorkout(w.exercise, w.validReps, 0, w.seconds, clientId, true)
          collected.push(r)
          newParties.push(...celebrationsFor(r))
          doneKeys.current.add(w.exercise)
        } catch (e) {
          if (e instanceof GameApiError && e.code === 'manual_cap_reached') {
            hitCap = true
            doneKeys.current.add(w.exercise)
          } else if (e instanceof GameApiError && e.code === 'network') {
            // senza rete lo tengo sul telefono e lo invio appena si torna online
            const stored = enqueue({ clientId, exercise: w.exercise, validReps: w.validReps, rejectedReps: 0, seconds: w.seconds, queuedAt: Date.now(), manual: true })
            if (!stored) throw new GameApiError('queue_full', e)
            offline = true
            doneKeys.current.add(w.exercise)
            window.dispatchEvent(new Event(QUEUE_CHANGED))
          } else {
            throw e
          }
        }
      }
      setResults(collected)
      setParties(newParties)
      setSeen(0)
      setCapped(hitCap)
      setQueued(offline)
      setFinished(true)
      if (newParties.length > 0) navigator.vibrate?.([60, 40, 60, 40, 140])
    } catch (e) {
      // quello già salvato resta tale: riprovando si salva solo il resto
      setResults(collected)
      setParties(newParties)
      setCapped(hitCap)
      setQueued(offline)
      setError(e instanceof GameApiError ? e.message : 'Salvataggio non riuscito. Riprova.')
    } finally {
      setSaving(false)
    }
  }

  if (finished) {
    const points = results.reduce((n, r) => n + r.points, 0)
    const last = results.at(-1)
    return (
      <>
        {seen < parties.length && <CelebrationOverlay item={parties[seen]} hasNext={seen + 1 < parties.length} onNext={() => setSeen((n) => n + 1)} />}
        <div className="saved" role="status" aria-label="Allenamento salvato">
          {results.length > 0 && (
            <p className="saved__points">
              +{points} <span>{points === 1 ? 'punto' : 'punti'}</span>
            </p>
          )}
          <p className="saved__line">Registrato senza telecamera: punti ridotti.{capped ? ' Hai raggiunto il limite di oggi: con la telecamera puoi continuare.' : ''}</p>
          {queued && (
            <p className="saved__line">
              <strong>Parte dell’allenamento è salvata sul telefono.</strong> Manca la connessione: la invio da solo appena torna la rete.
            </p>
          )}
          {last && (
            <>
              <p className="saved__line">
                Totale <strong>{last.total_points}</strong> · Livello {last.level.level} <strong>{last.level.name}</strong>
              </p>
              {last.streak.current > 0 && (
                <p className="saved__line">
                  🔥 Serie: <strong>{last.streak.current}</strong> {last.streak.current === 1 ? 'giorno' : 'giorni'}
                </p>
              )}
            </>
          )}
          <button type="button" className="btn btn--ghost" onClick={onDone}>
            Ok
          </button>
        </div>
      </>
    )
  }

  return (
    <div className="save">
      {user ? (
        <>
          <p className="save__preview">
            {rules.data ? (
              <>
                Valgono circa <strong>{preview} {preview === 1 ? 'punto' : 'punti'}</strong>
              </>
            ) : (
              'Calcolo i punti…'
            )}
            <small>
              Senza telecamera i punti sono ridotti, con un limite giornaliero di {mr.dailyCap}. Gli esercizi senza punteggio non contano.
            </small>
          </p>
          {error && (
            <p className="form__error" role="alert">
              {error}
            </p>
          )}
          <button type="button" className="btn" disabled={saving} onClick={() => void save()}>
            {saving ? 'Salvo…' : 'Salva allenamento'}
          </button>
          <button type="button" className="btn btn--ghost btn--small" disabled={saving} onClick={onDone}>
            Non salvare
          </button>
        </>
      ) : (
        <>
          <p className="save__preview">Per salvare l’allenamento e salire in classifica serve un account (vedi docs/SUPABASE.md).</p>
          <button type="button" className="btn btn--ghost" onClick={onDone}>
            Chiudi
          </button>
        </>
      )}
    </div>
  )
}
