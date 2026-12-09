import type { NormalizedLandmark } from '@mediapipe/tasks-vision'
import { BODY_CONNECTIONS, BODY_POINTS } from './landmarks.ts'

export interface DrawColors {
  line: string
  point: string
}

/** Sotto questa soglia un punto è considerato poco affidabile e non viene disegnato. */
const MIN_DRAW_VISIBILITY = 0.4

/** Disegna lo scheletro. Pulisce sempre il canvas; con `landmarks = null` resta vuoto. */
export function drawPose(
  ctx: CanvasRenderingContext2D,
  landmarks: NormalizedLandmark[] | null,
  colors: DrawColors,
) {
  const { width, height } = ctx.canvas
  ctx.clearRect(0, 0, width, height)
  if (!landmarks) return

  const lineWidth = Math.max(2, width * 0.007)
  const radius = lineWidth * 1.6
  const seen = (i: number) => (landmarks[i]?.visibility ?? 0) >= MIN_DRAW_VISIBILITY

  ctx.lineCap = 'round'
  ctx.lineWidth = lineWidth
  ctx.strokeStyle = colors.line
  ctx.beginPath()
  for (const [a, b] of BODY_CONNECTIONS) {
    if (!seen(a) || !seen(b)) continue
    ctx.moveTo(landmarks[a].x * width, landmarks[a].y * height)
    ctx.lineTo(landmarks[b].x * width, landmarks[b].y * height)
  }
  ctx.stroke()

  ctx.fillStyle = colors.point
  ctx.beginPath()
  for (const i of BODY_POINTS) {
    if (!seen(i)) continue
    const x = landmarks[i].x * width
    const y = landmarks[i].y * height
    ctx.moveTo(x + radius, y)
    ctx.arc(x, y, radius, 0, Math.PI * 2)
  }
  ctx.fill()
}
