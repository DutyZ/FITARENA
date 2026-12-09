import type { PoseLandmarker } from '@mediapipe/tasks-vision'

// Modello e file wasm sono serviti dalla nostra stessa app (cartella public/):
// niente CDN, niente video che esce dal telefono.
// "lite" è il modello più veloce, pensato per i telefoni.
const BASE = import.meta.env.BASE_URL
const WASM_PATH = `${BASE}mediapipe/wasm`
const MODEL_PATH = `${BASE}models/pose_landmarker_lite.task`

export interface LoadedLandmarker {
  landmarker: PoseLandmarker
  /** Backend realmente in uso: la GPU è molto più veloce, la CPU è il ripiego. */
  delegate: 'GPU' | 'CPU'
}

let cached: Promise<LoadedLandmarker> | null = null

/** Carica il modello una sola volta; le chiamate successive riusano lo stesso. */
export function loadPoseLandmarker(): Promise<LoadedLandmarker> {
  if (!cached) {
    cached = create().catch((err) => {
      cached = null // permette di riprovare
      throw err
    })
  }
  return cached
}

async function create(): Promise<LoadedLandmarker> {
  // Import dinamico: la libreria (pesante) si scarica solo quando serve.
  const { FilesetResolver, PoseLandmarker } = await import('@mediapipe/tasks-vision')
  const fileset = await FilesetResolver.forVisionTasks(WASM_PATH)

  const make = (delegate: 'GPU' | 'CPU') =>
    PoseLandmarker.createFromOptions(fileset, {
      baseOptions: { modelAssetPath: MODEL_PATH, delegate },
      runningMode: 'VIDEO',
      numPoses: 1,
      minPoseDetectionConfidence: 0.5,
      minPosePresenceConfidence: 0.5,
      minTrackingConfidence: 0.5,
    })

  try {
    return { landmarker: await make('GPU'), delegate: 'GPU' }
  } catch (gpuError) {
    console.warn('[pose] GPU non disponibile, uso la CPU', gpuError)
    return { landmarker: await make('CPU'), delegate: 'CPU' }
  }
}
