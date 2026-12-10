import { useEffect, useState } from 'react'
import { APP_NAME } from '../edition.ts'
import { TUTORIAL_STEPS } from '../tutorial/steps.ts'
import Confetti from './Confetti.tsx'
import ExerciseDemo from './ExerciseDemo.tsx'

/** Gli esempi dei sei esercizi, uno dopo l'altro. */
function DemoCarousel({ ids }: { ids: readonly string[] }) {
  const [i, setI] = useState(0)
  useEffect(() => {
    const t = window.setInterval(() => setI((n) => (n + 1) % ids.length), 3600)
    return () => window.clearInterval(t)
  }, [ids.length])
  return (
    <div className="tutorial__demo" key={ids[i]}>
      <ExerciseDemo exerciseId={ids[i]} compact />
      <div className="tutorial__dots tutorial__dots--small" aria-hidden="true">
        {ids.map((id, n) => (
          <span key={id} className={n === i ? 'on' : ''} />
        ))}
      </div>
    </div>
  )
}

/**
 * Il tutorial a schermo intero: si attraversa passo per passo. La prima volta non si può saltare;
 * rivedendolo dal Profilo (`replay`) c'è anche la X per chiudere.
 */
export default function Tutorial({ onDone, replay = false }: { onDone: () => void; replay?: boolean }) {
  const [index, setIndex] = useState(0)
  const step = TUTORIAL_STEPS[index]
  const last = index === TUTORIAL_STEPS.length - 1

  return (
    <div className="tutorial" role="dialog" aria-modal="true" aria-label={`Tutorial di ${APP_NAME}`}>
      {last && <Confetti count={26} />}
      <div className="tutorial__top">
        <span className="tutorial__count">
          {index + 1} / {TUTORIAL_STEPS.length}
        </span>
        {replay && (
          <button type="button" className="tutorial__close" onClick={onDone} aria-label="Chiudi il tutorial">
            ✕
          </button>
        )}
      </div>

      <div className="tutorial__step" key={step.id}>
        <div className="tutorial__art" aria-hidden={step.art.kind === 'emoji'}>
          {step.art.kind === 'emoji' ? <span className="tutorial__emoji">{step.art.value}</span> : <DemoCarousel ids={step.art.ids} />}
        </div>
        <h2>{step.title}</h2>
        {step.body.map((p) => (
          <p key={p}>{p}</p>
        ))}
      </div>

      <div className="tutorial__footer">
        <div className="tutorial__dots" aria-hidden="true">
          {TUTORIAL_STEPS.map((s, n) => (
            <span key={s.id} className={n === index ? 'on' : n < index ? 'done' : ''} />
          ))}
        </div>
        <div className="btn-row btn-row--even">
          <button type="button" className="btn btn--ghost" disabled={index === 0} onClick={() => setIndex((n) => n - 1)}>
            Indietro
          </button>
          <button type="button" className="btn" onClick={() => (last ? onDone() : setIndex((n) => n + 1))}>
            {last ? 'Iniziamo!' : 'Avanti'}
          </button>
        </div>
      </div>
    </div>
  )
}
