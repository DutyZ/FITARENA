import type { NormalizedLandmark, PoseLandmarker } from '@mediapipe/tasks-vision'
import {
  analysisKey,
  BrightnessMeter,
  buildAnalysis,
  classifyLight,
  evaluateFraming,
  Stabilizer,
  type Analysis,
  type LightState,
} from './analysis.ts'
import { SkeletonPainter, type DrawColors, type SkeletonPlan } from './draw.ts'

/** Dati di un singolo frame: è quello che useranno gli esercizi per contare le ripetizioni. */
export interface PoseFrame {
  /** Punti normalizzati (x, y in 0..1 rispetto all'immagine), null se nessuna persona. */
  landmarks: NormalizedLandmark[] | null
  /** Punti in metri, centrati sulle anche: utili per calcolare gli angoli in 3D. */
  worldLandmarks: NormalizedLandmark[] | null
  /** Istante del frame (ms, performance.now). */
  timestamp: number
  /** Tempo impiegato dal modello su questo frame. */
  inferenceMs: number
}

export interface PoseStats {
  fps: number
  /** Media del tempo di inferenza nell'ultima finestra di misura. */
  inferenceMs: number
}

export interface PoseEngineOptions {
  video: HTMLVideoElement
  /** Canvas sovrapposto al video, dove viene disegnato lo scheletro. */
  canvas: HTMLCanvasElement
  landmarker: PoseLandmarker
  colors: DrawColors
  /** Quali punti del corpo disegnare (dipende dall'esercizio). */
  skeleton: SkeletonPlan
  /** Chiamata a ogni frame elaborato. */
  onFrame?: (frame: PoseFrame) => void
  /** Chiamata solo quando l'analisi (inquadratura/luce) cambia davvero. */
  onAnalysis?: (analysis: Analysis) => void
  /** Chiamata circa due volte al secondo. */
  onStats?: (stats: PoseStats) => void
  /** Chiamata se il riconoscimento si blocca: l'engine si ferma da solo. */
  onError?: (error: unknown) => void
}

const STATS_EVERY_MS = 500
const BRIGHTNESS_EVERY_MS = 400
/** Frame consecutivi richiesti prima di cambiare l'indicatore (~0,2 s a 30 FPS). */
const STABLE_FRAMES = 6

/**
 * Legge il video, lancia MediaPipe su ogni frame nuovo, disegna lo scheletro
 * e calcola FPS e qualità dell'inquadratura. Non sa nulla di React.
 */
export class PoseEngine {
  private readonly opts: PoseEngineOptions
  private readonly ctx: CanvasRenderingContext2D
  private readonly painter: SkeletonPainter
  private readonly brightnessMeter = new BrightnessMeter()
  private readonly stabilizer = new Stabilizer<Analysis>(STABLE_FRAMES, analysisKey)

  private running = false
  private handle = 0
  private usingVideoCallback = false

  private lastVideoTime = -1
  private lastTimestamp = 0

  private brightness: number | null = null
  private light: LightState = 'unknown'
  private lastBrightnessAt = 0

  private lastAnalysisKey = ''

  private statsStart = 0
  private statsFrames = 0
  private statsInferenceSum = 0

  constructor(opts: PoseEngineOptions) {
    this.opts = opts
    this.ctx = opts.canvas.getContext('2d')!
    this.painter = new SkeletonPainter(opts.skeleton)
  }

  start() {
    if (this.running) return
    this.running = true
    this.statsStart = performance.now()
    this.statsFrames = 0
    this.statsInferenceSum = 0
    this.schedule()
  }

  stop() {
    this.running = false
    const { video } = this.opts
    if (this.usingVideoCallback) video.cancelVideoFrameCallback(this.handle)
    else cancelAnimationFrame(this.handle)
    this.ctx.clearRect(0, 0, this.opts.canvas.width, this.opts.canvas.height)
  }

  private schedule() {
    const { video } = this.opts
    this.usingVideoCallback = 'requestVideoFrameCallback' in video
    this.handle = this.usingVideoCallback
      ? video.requestVideoFrameCallback(this.tick)
      : requestAnimationFrame(this.tick)
  }

  private tick = () => {
    if (!this.running) return
    const { video } = this.opts
    // Elaboro solo se il video ha un frame nuovo (con rAF si può essere più veloci della camera)
    if (video.readyState >= 2 && video.videoWidth > 0 && video.currentTime !== this.lastVideoTime) {
      this.lastVideoTime = video.currentTime
      try {
        this.processFrame()
      } catch (error) {
        this.stop()
        this.opts.onError?.(error)
        return
      }
    }
    this.schedule()
  }

  private processFrame() {
    const { video, canvas, landmarker, colors } = this.opts

    if (canvas.width !== video.videoWidth || canvas.height !== video.videoHeight) {
      canvas.width = video.videoWidth
      canvas.height = video.videoHeight
    }

    // MediaPipe vuole timestamp strettamente crescenti
    const t0 = performance.now()
    const timestamp = Math.max(t0, this.lastTimestamp + 1)
    this.lastTimestamp = timestamp

    const result = landmarker.detectForVideo(video, timestamp)
    const inferenceMs = performance.now() - t0

    const landmarks = result.landmarks[0] ?? null
    const worldLandmarks = result.worldLandmarks[0] ?? null

    this.painter.draw(this.ctx, landmarks, colors)
    this.updateAnalysis(landmarks, t0)
    this.opts.onFrame?.({ landmarks, worldLandmarks, timestamp, inferenceMs })
    this.updateStats(inferenceMs)
  }

  private updateAnalysis(landmarks: NormalizedLandmark[] | null, now: number) {
    if (now - this.lastBrightnessAt >= BRIGHTNESS_EVERY_MS) {
      this.lastBrightnessAt = now
      this.brightness = this.brightnessMeter.measure(this.opts.video)
      this.light = classifyLight(this.brightness, this.light)
    }

    const raw = buildAnalysis(evaluateFraming(landmarks), this.light, this.brightness)
    const stable = this.stabilizer.push(raw)
    const key = analysisKey(stable)
    if (key !== this.lastAnalysisKey) {
      this.lastAnalysisKey = key
      this.opts.onAnalysis?.(stable)
    }
  }

  private updateStats(inferenceMs: number) {
    this.statsFrames++
    this.statsInferenceSum += inferenceMs
    const now = performance.now()
    const elapsed = now - this.statsStart
    if (elapsed >= STATS_EVERY_MS) {
      this.opts.onStats?.({
        fps: (this.statsFrames * 1000) / elapsed,
        inferenceMs: this.statsInferenceSum / this.statsFrames,
      })
      this.statsStart = now
      this.statsFrames = 0
      this.statsInferenceSum = 0
    }
  }
}
