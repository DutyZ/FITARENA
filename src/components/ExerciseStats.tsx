import {
  EXERCISES,
  HOLD_FAULT_MESSAGES,
  HOLD_PHASE_LABELS,
  PHASE_LABELS,
  REP_ERROR_MESSAGES,
  type ExerciseId,
  type ExerciseState,
  type HoldState,
  type RepState,
} from '../exercises/index.ts'

type Props = { exerciseId: ExerciseId; state: ExerciseState }

export default function ExerciseStats({ exerciseId, state }: Props) {
  const { label, describeLive } = EXERCISES[exerciseId]

  return (
    <section className="reps" aria-label={label}>
      <div className="reps__head">
        <h2>{label}</h2>
        <span className={'reps__phase reps__phase--' + state.phase}>
          {state.kind === 'reps' ? PHASE_LABELS[state.phase] : HOLD_PHASE_LABELS[state.phase]}
        </span>
      </div>

      {state.kind === 'reps' ? <RepsBody state={state} /> : <HoldBody state={state} />}

      <p className="reps__live" aria-hidden="true">
        {describeLive(state)}
      </p>
    </section>
  )
}

function RepsBody({ state }: { state: RepState }) {
  const { counts, lastRep } = state
  return (
    <>
      <div className="reps__counters" aria-live="polite">
        <Counter label="Valide" value={counts.valid} tone="ok" />
        <Counter label="Scartate" value={counts.rejected} tone="bad" />
        <Counter label="Fatti" value={counts.total} />
      </div>

      <p className="reps__summary">
        {counts.total} fatti, {counts.valid} validi
      </p>

      {lastRep &&
        (lastRep.valid ? (
          <p className="reps__last reps__last--ok" role="status">
            ✓ Ultima ripetizione valida
          </p>
        ) : (
          <p className="reps__last reps__last--bad" role="status">
            <span className="reps__last-label">Ultimo errore</span>
            {lastRep.errors.map((e) => REP_ERROR_MESSAGES[e]).join(' · ')}
          </p>
        ))}
    </>
  )
}

function HoldBody({ state }: { state: HoldState }) {
  const paused = state.phase === 'paused'
  return (
    <>
      <div className={'timer' + (paused ? ' timer--paused' : '')} aria-live="off">
        <strong>{formatClock(state.seconds)}</strong>
        <span>secondi validi</span>
      </div>

      <div className="reps__counters reps__counters--two">
        <Counter label="Cedimenti" value={state.faults} tone={state.faults > 0 ? 'bad' : undefined} />
        <Counter label="Persi (s)" value={Math.round(state.lostSeconds)} />
      </div>

      {state.fault ? (
        <p className="reps__last reps__last--bad" role="status">
          <span className="reps__last-label">{paused ? 'Cronometro in pausa' : 'Attenzione'}</span>
          {HOLD_FAULT_MESSAGES[state.fault]}
        </p>
      ) : state.phase === 'holding' ? (
        <p className="reps__last reps__last--ok" role="status">
          ✓ Corpo in linea
        </p>
      ) : null}
    </>
  )
}

function Counter({ label, value, tone }: { label: string; value: number; tone?: 'ok' | 'bad' }) {
  return (
    <div className={'counter' + (tone ? ` counter--${tone}` : '')}>
      {/* key = valore: a ogni cambio il numero si rimonta e rifà l'animazione "pop" */}
      <strong key={value}>{value}</strong>
      <span>{label}</span>
    </div>
  )
}

/** 75.4 → "1:15" */
function formatClock(seconds: number): string {
  const whole = Math.floor(seconds)
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`
}
