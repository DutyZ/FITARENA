import { useEffect, useRef, useState, type FormEvent } from 'react'
import { GameApiError } from '../game/api.ts'
import { ImageError, prepareImage } from '../meal/image.ts'
import { AI_MEALS_ENABLED } from '../edition.ts'
import { addMeal, analyzeMeal, type MealEstimate, type MealInput } from '../plan/api.ts'

type Step =
  | { kind: 'idle' }
  | { kind: 'describing' }
  | { kind: 'analyzing'; input: MealInput; correction?: string; previous?: MealEstimate }
  | { kind: 'review'; input: MealInput; meal: MealEstimate }
  | { kind: 'correcting'; input: MealInput; meal: MealEstimate }

const CONFIDENCE: Record<MealEstimate['confidence'], string> = {
  high: 'Stima abbastanza sicura',
  medium: 'Stima approssimativa',
  low: 'Stima incerta: controlla bene',
}

/**
 * Dalla foto di un piatto alle calorie: scatta → l'IA stima → "è questo che hai mangiato?" → salva,
 * oppure correggi a parole ("è risotto al formaggio") e ricalcola.
 */
export default function MealCapture({ onAdded }: { onAdded: () => void }) {
  return AI_MEALS_ENABLED ? <MealCaptureAi onAdded={onAdded} /> : <PremiumLock onAdded={onAdded} />
}

/** Edizione pubblica: la stima con l'IA è una funzione Premium (in arrivo). Intanto si scrive il pasto a mano. */
function PremiumLock({ onAdded }: { onAdded: () => void }) {
  return (
    <section className="card capture" aria-label="Aggiungi un pasto">
      <h3>Aggiungi un pasto</h3>
      <p className="notice">
        <strong>Calorie da foto o da testo: in arrivo con Premium.</strong> Presto potrai fotografare il piatto (o scrivere cosa hai mangiato) e calcolo io le calorie. Intanto scrivi nome e calorie a mano.
      </p>
      <ManualMeal onAdded={onAdded} />
    </section>
  )
}

function MealCaptureAi({ onAdded }: { onAdded: () => void }) {
  const [step, setStep] = useState<Step>({ kind: 'idle' })
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const cameraRef = useRef<HTMLInputElement>(null)
  const galleryRef = useRef<HTMLInputElement>(null)
  // incrementa a ogni nuova foto/annullamento: una risposta in ritardo di una foto vecchia viene ignorata
  const runRef = useRef(0)
  const previewRef = useRef<string | null>(null)

  const forget = () => {
    if (previewRef.current) URL.revokeObjectURL(previewRef.current)
    previewRef.current = null
  }
  useEffect(() => forget, [])

  function reset() {
    runRef.current++
    forget()
    setStep({ kind: 'idle' })
    setError(null)
  }

  async function analyze(input: MealInput, correction?: string, previous?: MealEstimate) {
    const run = ++runRef.current
    setError(null)
    setStep({ kind: 'analyzing', input, correction, previous })
    try {
      const meal = await analyzeMeal(input, correction, previous)
      if (run !== runRef.current) return
      setStep({ kind: 'review', input, meal })
    } catch (err) {
      if (run !== runRef.current) return
      setError(err instanceof GameApiError ? err.message : 'Qualcosa è andato storto. Riprova.')
      // con una stima già fatta si può tornare a quella; altrimenti si riparte
      setStep(previous ? { kind: 'review', input, meal: previous } : input.description ? { kind: 'describing' } : { kind: 'idle' })
      if (!previous) forget()
    }
  }

  async function onPick(file: File | undefined) {
    if (!file) return
    setError(null)
    try {
      const image = await prepareImage(file)
      forget()
      previewRef.current = image.previewUrl
      void analyze({ image })
    } catch (err) {
      setError(err instanceof ImageError ? err.message : 'Non riesco a leggere la foto.')
    }
  }

  async function save(meal: MealEstimate, input: MealInput) {
    if (busy) return
    setBusy(true)
    setError(null)
    try {
      await addMeal({ name: meal.name, kcal: meal.kcal, grams: meal.grams, protein_g: meal.protein_g, carbs_g: meal.carbs_g, fat_g: meal.fat_g, source: input.image ? 'photo' : 'text', items: meal.items })
      reset()
      onAdded()
    } catch (err) {
      setError(err instanceof GameApiError ? err.message : 'Non sono riuscito a salvare il pasto.')
    } finally {
      setBusy(false)
    }
  }

  const picker = (ref: React.RefObject<HTMLInputElement | null>, capture: boolean) => (
    <input
      ref={ref}
      type="file"
      accept="image/*"
      capture={capture ? 'environment' : undefined}
      hidden
      onChange={(e) => {
        void onPick(e.target.files?.[0])
        e.target.value = '' // permette di riscegliere la stessa foto
      }}
    />
  )

  return (
    <section className="card capture" aria-label="Aggiungi un pasto">
      <h3>Aggiungi un pasto</h3>
      {picker(cameraRef, true)}
      {picker(galleryRef, false)}

      {step.kind === 'idle' && (
        <>
          <p className="muted">Fotografa il piatto, oppure scrivi cosa hai mangiato: ti dico quante calorie ha. Poi confermi o correggi.</p>
          <div className="btn-row btn-row--even">
            <button type="button" className="btn" onClick={() => cameraRef.current?.click()}>
              Scatta una foto
            </button>
            <button type="button" className="btn btn--ghost" onClick={() => galleryRef.current?.click()}>
              Dalla galleria
            </button>
          </div>
          <button type="button" className="btn btn--ghost" onClick={() => setStep({ kind: 'describing' })}>
            Scrivi cosa hai mangiato
          </button>
          <p className="capture__privacy">La foto (o il testo che scrivi) viene inviata a Google (Gemini) per la stima e non viene salvata da noi. Sul piano gratuito Google può usarla per migliorare i suoi servizi: evita foto con persone o dati personali.</p>
        </>
      )}

      {step.kind === 'describing' && <DescribeForm onSubmit={(description) => void analyze({ description })} onBack={reset} />}

      {'input' in step && step.input.image && <img className="capture__photo" src={step.input.image.previewUrl} alt="Il tuo piatto" />}
      {'input' in step && !step.input.image && step.input.description && <p className="capture__said">“{step.input.description}”</p>}

      {step.kind === 'analyzing' && (
        <p className="cam__loading" role="status">
          <span className="spinner" aria-hidden="true" />
          {step.correction ? 'Ricalcolo con la tua correzione…' : step.input.image ? 'Guardo il piatto…' : 'Calcolo le calorie…'}
        </p>
      )}

      {step.kind === 'review' && (
        <div className="capture__result">
          <p className="capture__ask">È questo che hai mangiato?</p>
          <h4 className="capture__name">{step.meal.name}</h4>
          <p className="capture__kcal">
            {step.meal.kcal} <span>kcal</span>
            <small> · circa {step.meal.grams} g</small>
          </p>
          <p className="capture__macros">
            Proteine {step.meal.protein_g} g · Carboidrati {step.meal.carbs_g} g · Grassi {step.meal.fat_g} g
          </p>
          {step.meal.items.length > 0 && (
            <ul className="capture__items">
              {step.meal.items.map((it, i) => (
                <li key={`${it.name}-${i}`}>
                  <span>{it.name}</span>
                  <small>
                    {it.grams} g · {it.kcal} kcal
                  </small>
                </li>
              ))}
            </ul>
          )}
          <p className="muted">
            {CONFIDENCE[step.meal.confidence]}
            {step.meal.note ? ` — ${step.meal.note}` : ''}
          </p>
          <div className="btn-row btn-row--even">
            <button type="button" className="btn" disabled={busy} onClick={() => void save(step.meal, step.input)}>
              {busy ? 'Salvo…' : 'Sì, salva'}
            </button>
            <button type="button" className="btn btn--ghost" disabled={busy} onClick={() => setStep({ kind: 'correcting', input: step.input, meal: step.meal })}>
              No, correggi
            </button>
          </div>
          <button type="button" className="btn btn--ghost btn--small" onClick={reset}>
            Scarta
          </button>
        </div>
      )}

      {step.kind === 'correcting' && (
        <CorrectionForm
          meal={step.meal}
          onSubmit={(text) => void analyze(step.input, text, step.meal)}
          onBack={() => setStep({ kind: 'review', input: step.input, meal: step.meal })}
        />
      )}

      {error && (
        <p className="form__error" role="alert">
          {error}
        </p>
      )}

      <ManualMeal onAdded={onAdded} />
    </section>
  )
}

/** "Scrivi cosa hai mangiato": una descrizione libera, anche senza quantità. */
function DescribeForm({ onSubmit, onBack }: { onSubmit: (description: string) => void; onBack: () => void }) {
  const [text, setText] = useState('')
  const ready = text.trim().length >= 3
  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (ready) onSubmit(text.trim())
  }
  return (
    <form className="form" onSubmit={submit}>
      <label className="field">
        <span>Cosa hai mangiato?</span>
        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          maxLength={600}
          rows={4}
          placeholder="es. un panino con salame, mozzarella e insalata"
          autoFocus
        />
        <small>Scrivilo come lo diresti a un amico. Se sai le quantità aggiungile (“150 g di pasta al pomodoro”): sono più precise; altrimenti stimo una porzione normale.</small>
      </label>
      <div className="btn-row btn-row--even">
        <button type="submit" className="btn" disabled={!ready}>
          Calcola le calorie
        </button>
        <button type="button" className="btn btn--ghost" onClick={onBack}>
          Indietro
        </button>
      </div>
    </form>
  )
}

function CorrectionForm({ meal, onSubmit, onBack }: { meal: MealEstimate; onSubmit: (text: string) => void; onBack: () => void }) {
  const [text, setText] = useState('')
  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (text.trim()) onSubmit(text.trim())
  }
  return (
    <form className="form" onSubmit={submit}>
      <label className="field">
        <span>Cosa non torna?</span>
        <input value={text} onChange={(e) => setText(e.target.value)} maxLength={300} placeholder="es. è risotto al formaggio, non allo zafferano" autoFocus />
        <small>Puoi correggere il piatto ("era {meal.name.toLowerCase()}? no, è…") o la quantità ("la porzione era più piccola, circa 200 g").</small>
      </label>
      <div className="btn-row btn-row--even">
        <button type="submit" className="btn" disabled={!text.trim()}>
          Ricalcola
        </button>
        <button type="button" className="btn btn--ghost" onClick={onBack}>
          Indietro
        </button>
      </div>
    </form>
  )
}

/** Alternativa senza foto: nome e calorie scritti a mano. */
function ManualMeal({ onAdded }: { onAdded: () => void }) {
  const [open, setOpen] = useState(false)
  const [name, setName] = useState('')
  const [kcal, setKcal] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function submit(e: FormEvent) {
    e.preventDefault()
    const k = Math.round(Number(kcal.replace(',', '.')))
    if (!name.trim() || !Number.isFinite(k) || k < 0 || k > 5000) {
      setError('Scrivi il nome e le calorie (da 0 a 5000).')
      return
    }
    setBusy(true)
    setError(null)
    try {
      await addMeal({ name: name.trim(), kcal: k, source: 'manual' })
      setName('')
      setKcal('')
      setOpen(false)
      onAdded()
    } catch (err) {
      setError(err instanceof GameApiError ? err.message : 'Non sono riuscito a salvare.')
    } finally {
      setBusy(false)
    }
  }

  if (!open) {
    return (
      <button type="button" className="btn btn--ghost btn--small" onClick={() => setOpen(true)}>
        Scrivi a mano
      </button>
    )
  }
  return (
    <form className="form capture__manual" onSubmit={submit}>
      <div className="form__row">
        <label className="field">
          <span>Cosa hai mangiato</span>
          <input value={name} onChange={(e) => setName(e.target.value)} maxLength={120} />
        </label>
        <label className="field">
          <span>Calorie</span>
          <input value={kcal} onChange={(e) => setKcal(e.target.value)} inputMode="numeric" />
        </label>
      </div>
      {error && <p className="form__error">{error}</p>}
      <div className="btn-row btn-row--even">
        <button type="submit" className="btn btn--small" disabled={busy}>
          Aggiungi
        </button>
        <button type="button" className="btn btn--ghost btn--small" onClick={() => setOpen(false)}>
          Annulla
        </button>
      </div>
    </form>
  )
}
