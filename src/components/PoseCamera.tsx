import { useCallback, useEffect, useRef, useState } from 'react'
import {
  CameraError,
  DEFAULT_SKELETON,
  loadPoseLandmarker,
  openFrontCamera,
  PoseEngine,
  SKELETONS,
  stopStream,
  type Analysis,
  type BodyPart,
  type CameraErrorKind,
  type PoseStats,
} from '../pose/index.ts'
import { EXERCISES, HOLD_FAULT_MESSAGES, REP_ERROR_MESSAGES, type ExerciseDetector, type ExerciseId, type ExerciseState } from '../exercises/index.ts'
import { announcement } from '../exercises/announce.ts'
import { say, setVoiceEnabled, speechSupported, stopSpeaking, unlockSpeech, voiceEnabled } from '../pose/speech.ts'
import ExerciseGuide from './ExerciseGuide.tsx'
import ExerciseStats from './ExerciseStats.tsx'
import SaveWorkout from './SaveWorkout.tsx'

/** Ogni quanto (ms) aggiornare lo schermo con gli angoli live; i cambi importanti sono immediati. */
const LIVE_REFRESH_MS = 150

type Phase = 'idle' | 'camera' | 'model' | 'running' | 'error'

interface ErrorInfo {
  title: string
  detail: string
}

const CAMERA_ERRORS: Record<CameraErrorKind, ErrorInfo> = {
  denied: {
    title: 'Permesso alla telecamera negato',
    detail:
      'Senza telecamera non posso vedere i tuoi esercizi. Tocca il lucchetto (o l’icona delle impostazioni) accanto all’indirizzo, imposta la Fotocamera su "Consenti", poi premi Riprova. Il video resta sul tuo telefono e non viene mai caricato.',
  },
  'not-found': {
    title: 'Nessuna telecamera trovata',
    detail: 'Questo dispositivo non sembra avere una telecamera frontale disponibile.',
  },
  'in-use': {
    title: 'Telecamera non disponibile',
    detail: 'Un’altra app o scheda la sta usando. Chiudila e premi Riprova.',
  },
  insecure: {
    title: 'Serve una connessione sicura (HTTPS)',
    detail:
      'Il browser blocca la telecamera sulle pagine non sicure. Apri l’app con HTTPS (vedi README, "Provare dal telefono").',
  },
  unsupported: {
    title: 'Browser non supportato',
    detail: 'Questo browser non permette l’accesso alla telecamera. Prova con Chrome o Safari aggiornati.',
  },
  unknown: {
    title: 'Impossibile avviare la telecamera',
    detail: 'Si è verificato un errore inatteso. Premi Riprova.',
  },
}

const MODEL_ERROR: ErrorInfo = {
  title: 'Impossibile caricare il riconoscimento',
  detail:
    'Il modello di riconoscimento non si è caricato. Controlla la connessione e premi Riprova. Se continua, ricarica la pagina.',
}

const RUNTIME_ERROR: ErrorInfo = {
  title: 'Il riconoscimento si è fermato',
  detail: 'Qualcosa è andato storto durante l’analisi. Premi Riprova.',
}

const PART_LABEL: Record<BodyPart, string> = {
  head: 'testa',
  shoulders: 'spalle',
  hips: 'fianchi',
  knees: 'ginocchia',
  ankles: 'caviglie',
}

function framingText(a: Analysis): string {
  switch (a.framing.state) {
    case 'full':
      return 'Corpo intero inquadrato'
    case 'no-person':
      return 'Non ti vedo: mettiti davanti alla telecamera'
    case 'partial':
      return `Allontanati: mancano ${a.framing.missing.map((p) => PART_LABEL[p]).join(', ')}`
  }
}

function lightText(a: Analysis): string {
  switch (a.light) {
    case 'ok':
      return 'Luce sufficiente'
    case 'dark':
      return 'Troppo buio: accendi una luce'
    case 'bright':
      return 'Troppa luce: evita il controluce'
    case 'unknown':
      return 'Controllo la luce…'
  }
}

function cssVar(name: string): string {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim()
}

/** True se cambia qualcosa che l'utente deve vedere subito (fase, ripetizioni, errori). */
function changedMeaningfully(a: ExerciseState, b: ExerciseState): boolean {
  if (a.kind !== b.kind) return true
  if (a.kind === 'reps' && b.kind === 'reps') {
    return a.phase !== b.phase || a.counts.total !== b.counts.total || a.lastRep !== b.lastRep
  }
  if (a.kind === 'hold' && b.kind === 'hold') {
    return a.phase !== b.phase || a.fault !== b.fault || a.faults !== b.faults
  }
  return true
}

/** Lampo verde "+1" / rosso con il motivo sul video: la key rimonta l'elemento a ogni novità e rifà l'animazione. */
function RepFlash({ state }: { state: ExerciseState }) {
  if (state.kind === 'reps') {
    const rep = state.lastRep
    if (!rep) return null
    return rep.valid ? (
      <div key={`ok-${state.counts.total}`} className="flash flash--ok" aria-hidden="true">
        <span className="flash__text">+1</span>
      </div>
    ) : (
      <div key={`bad-${state.counts.total}`} className="flash flash--bad" aria-hidden="true">
        <span className="flash__text">{REP_ERROR_MESSAGES[rep.errors[0]]}</span>
      </div>
    )
  }
  if (state.faults === 0 || !state.lastFault) return null
  return (
    <div key={`fault-${state.faults}`} className="flash flash--bad" aria-hidden="true">
      <span className="flash__text">{HOLD_FAULT_MESSAGES[state.lastFault]}</span>
    </div>
  )
}

/** Vibrazione breve quando si conta una ripetizione (solo dove il telefono la supporta). */
function buzz(state: ExerciseState, before: ExerciseState) {
  if (state.kind === 'reps' && before.kind === 'reps' && state.lastRep && state.lastRep !== before.lastRep) {
    navigator.vibrate?.(state.lastRep.valid ? 25 : [60, 40, 60])
  } else if (state.kind === 'hold' && before.kind === 'hold' && state.faults > before.faults) {
    navigator.vibrate?.([80, 50, 80])
  }
}

/** Telecamera + riconoscimento per UN esercizio. Cambiando esercizio il componente riparte da zero (key). */
export default function PoseCamera({ exerciseId }: { exerciseId: ExerciseId }) {
  const exercise = EXERCISES[exerciseId]
  const videoRef = useRef<HTMLVideoElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const engineRef = useRef<PoseEngine | null>(null)
  const streamRef = useRef<MediaStream | null>(null)
  // incrementa a ogni avvio/arresto: un avvio ancora in corso capisce di essere stato annullato
  const sessionRef = useRef(0)
  const detectorRef = useRef<ExerciseDetector | null>(null)
  // quando è iniziato / finito l'allenamento (serve a calcolarne la durata)
  const startedAtRef = useRef<number | null>(null)
  const stoppedAtRef = useRef<number | null>(null)

  const [phase, setPhase] = useState<Phase>('idle')
  const [error, setError] = useState<ErrorInfo | null>(null)
  const [analysis, setAnalysis] = useState<Analysis | null>(null)
  const [stats, setStats] = useState<PoseStats | null>(null)
  const [exState, setExState] = useState<ExerciseState | null>(null)
  const [guideOpen, setGuideOpen] = useState(true)
  const [delegate, setDelegate] = useState<'GPU' | 'CPU' | null>(null)
  // Prima che parta il video: sul telefono il riquadro è verticale, su un computer (webcam) orizzontale. Poi vale la forma vera del video.
  const [aspect, setAspect] = useState(() => (typeof window !== 'undefined' && window.matchMedia?.('(min-width: 1024px)').matches ? '16 / 9' : '3 / 4'))
  const [voice, setVoice] = useState(voiceEnabled)

  const stop = useCallback(() => {
    if (startedAtRef.current !== null && stoppedAtRef.current === null) stoppedAtRef.current = Date.now()
    sessionRef.current++
    stopSpeaking()
    engineRef.current?.stop()
    engineRef.current = null
    stopStream(streamRef.current)
    streamRef.current = null
    if (videoRef.current) videoRef.current.srcObject = null
  }, [])

  // Spegne la telecamera quando si lascia la schermata
  useEffect(() => stop, [stop])

  const fail = useCallback(
    (info: ErrorInfo) => {
      stop()
      setError(info)
      setPhase('error')
    },
    [stop],
  )

  const start = useCallback(async () => {
    const video = videoRef.current
    const canvas = canvasRef.current
    if (!video || !canvas) return

    stop()
    unlockSpeech() // su iPhone la voce parte solo se è stata "sbloccata" da un tocco
    const session = sessionRef.current
    const cancelled = () => session !== sessionRef.current

    setError(null)
    setAnalysis(null)
    setStats(null)
    setGuideOpen(false)
    setPhase('camera')

    // 1) telecamera
    let stream: MediaStream
    try {
      stream = await openFrontCamera()
    } catch (err) {
      if (cancelled()) return
      fail(CAMERA_ERRORS[err instanceof CameraError ? err.kind : 'unknown'])
      return
    }
    if (cancelled()) {
      stopStream(stream)
      return
    }
    streamRef.current = stream

    try {
      video.srcObject = stream
      await video.play()
    } catch {
      if (!cancelled()) fail(CAMERA_ERRORS.unknown)
      return
    }
    if (cancelled()) return
    if (video.videoWidth && video.videoHeight) {
      setAspect(`${video.videoWidth} / ${video.videoHeight}`)
    }

    // 2) modello
    setPhase('model')
    let loaded
    try {
      loaded = await loadPoseLandmarker()
    } catch (err) {
      console.error('[pose] caricamento modello fallito', err)
      if (!cancelled()) fail(MODEL_ERROR)
      return
    }
    if (cancelled()) return
    setDelegate(loaded.delegate)

    // 3) riconoscimento su ogni frame
    const detector = exercise.create()
    detectorRef.current = detector
    let published = detector.state
    // l'ultimo stato visto (published si aggiorna solo ~7 volte al secondo)
    let lastSeen = detector.state
    let publishedAt = 0
    setExState(published)

    const engine = new PoseEngine({
      video,
      canvas,
      landmarker: loaded.landmarker,
      colors: { line: cssVar('--accent'), point: cssVar('--text') },
      skeleton: SKELETONS[exerciseId] ?? DEFAULT_SKELETON,
      onFrame: (frame) => {
        const s = detector.update(frame)
        buzz(s, published)
        const phrase = announcement(lastSeen, s)
        lastSeen = s
        if (phrase) say(phrase)
        // React si aggiorna subito quando cambia qualcosa di importante, altrimenti ~7 volte al secondo
        if (changedMeaningfully(s, published) || frame.timestamp - publishedAt >= LIVE_REFRESH_MS) {
          published = s
          publishedAt = frame.timestamp
          setExState(s)
        }
      },
      onAnalysis: setAnalysis,
      onStats: setStats,
      onError: (e) => {
        console.error('[pose] errore durante il riconoscimento', e)
        fail(RUNTIME_ERROR)
      },
    })
    engineRef.current = engine
    startedAtRef.current = Date.now()
    stoppedAtRef.current = null
    engine.start()
    setPhase('running')
  }, [exercise, exerciseId, fail, stop])

  const running = phase === 'running'

  const resetCounters = useCallback(() => {
    const d = detectorRef.current
    if (!d) return
    d.reset()
    setExState(d.state)
    // un nuovo allenamento inizia adesso
    startedAtRef.current = Date.now()
    stoppedAtRef.current = running ? null : startedAtRef.current
  }, [running])

  const getDurationSec = useCallback(
    () => ((stoppedAtRef.current ?? Date.now()) - (startedAtRef.current ?? Date.now())) / 1000,
    [],
  )

  const busy = phase === 'camera' || phase === 'model'
  const ready = running && analysis?.ready === true

  const hasResult =
    exState !== null && (exState.kind === 'reps' ? exState.counts.total > 0 : exState.seconds > 0 || exState.faults > 0)

  return (
    <div className="cam">
      <button
        type="button"
        className="btn btn--ghost btn--small"
        aria-expanded={guideOpen}
        onClick={() => setGuideOpen((open) => !open)}
      >
        {guideOpen ? 'Nascondi le istruzioni' : 'Come posizionare il telefono'}
      </button>
      {guideOpen && <ExerciseGuide exerciseId={exerciseId} />}

      <div className="cam__stage" style={{ aspectRatio: aspect }}>
        {/* Il video è sempre nel DOM; è specchiato come in uno specchio, canvas incluso */}
        <video ref={videoRef} className="cam__media" playsInline muted autoPlay />
        <canvas ref={canvasRef} className="cam__media cam__canvas" />

        {running && exState && <RepFlash state={exState} />}

        {running && (
          <>
            <div className={'cam__pill' + (ready ? ' cam__pill--ok' : ' cam__pill--bad')}>
              <span className="cam__dot" />
              {ready ? 'Pronto' : 'Sistemati'}
            </div>
            <div className="cam__fps" aria-label="Prestazioni">
              <strong>{stats ? Math.round(stats.fps) : '–'}</strong> FPS
              <small>
                {stats ? `${Math.round(stats.inferenceMs)} ms` : ''}
                {delegate ? ` · ${delegate}` : ''}
              </small>
            </div>
          </>
        )}

        {!running && (
          <div className="cam__overlay">
            {phase === 'error' && error ? (
              <div role="alert" className="cam__error">
                <h2>{error.title}</h2>
                <p>{error.detail}</p>
                <button type="button" className="btn" onClick={start}>
                  Riprova
                </button>
              </div>
            ) : busy ? (
              <p className="cam__loading">
                <span className="spinner" aria-hidden="true" />
                {phase === 'camera' ? 'Attivo la telecamera…' : 'Carico il riconoscimento…'}
              </p>
            ) : (
              <div className="cam__intro">
                <p>
                  Sistema il telefono come indicato e allontanati finché non ti vedo{' '}
                  <strong>dalla testa ai piedi</strong>. Il video resta sul tuo dispositivo.
                </p>
                <button type="button" className="btn" onClick={start}>
                  Avvia telecamera
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {exState && (running || hasResult) && <ExerciseStats exerciseId={exerciseId} state={exState} />}
      <SaveWorkout exerciseId={exerciseId} state={exState} getDurationSec={getDurationSec} onSaved={resetCounters} />

      {running && (
        <>
          <ul className="checks" aria-live="polite">
            <Check ok={analysis?.framing.state === 'full'} text={analysis ? framingText(analysis) : 'Cerco il tuo corpo…'} />
            <Check ok={analysis?.light === 'ok'} text={analysis ? lightText(analysis) : 'Controllo la luce…'} />
          </ul>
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
          <div className="btn-row">
            <button type="button" className="btn btn--ghost" onClick={resetCounters}>
              Azzera
            </button>
            <button
              type="button"
              className="btn btn--ghost"
              onClick={() => {
                stop()
                setPhase('idle')
              }}
            >
              Ferma telecamera
            </button>
          </div>
        </>
      )}
    </div>
  )
}

function Check({ ok, text }: { ok: boolean; text: string }) {
  return (
    <li className={'check' + (ok ? ' check--ok' : ' check--bad')}>
      <span className="check__icon" aria-hidden="true">
        {ok ? '✓' : '!'}
      </span>
      {text}
    </li>
  )
}
