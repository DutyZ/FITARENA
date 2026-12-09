import type { NormalizedLandmark } from '@mediapipe/tasks-vision'
import { JOINT_INDEX, type JointName, type Side } from './landmarks.ts'

export interface DrawColors {
  line: string
  point: string
}

/**
 * Cosa mostrare sul corpo durante un esercizio: solo i punti che servono davvero.
 * Meno punti = schermo più pulito e attenzione sul movimento.
 */
export interface SkeletonPlan {
  /** 'best' = solo il lato del corpo più visibile (esercizi di profilo); 'both' = tutti e due. */
  sides: 'best' | 'both'
  /** Linee da tracciare: ogni catena è una sequenza di articolazioni (es. spalla → gomito → polso). */
  chains: readonly (readonly JointName[])[]
  /** Articolazioni con il pallino: le sole che l'esercizio misura. */
  dots: readonly JointName[]
}

/** Sotto questa soglia un punto è considerato poco affidabile e non viene disegnato. */
const MIN_DRAW_VISIBILITY = 0.4
/** Quanto deve essere più visibile l'altro lato per scambiare quello disegnato (niente sfarfallio). */
const SIDE_SWITCH_MARGIN = 0.15

function jointsOf(plan: SkeletonPlan): JointName[] {
  return [...new Set([...plan.chains.flat(), ...plan.dots])]
}

/** Visibilità media delle articolazioni del piano su un lato. */
function sideScore(landmarks: NormalizedLandmark[], plan: SkeletonPlan, side: Side): number {
  const joints = jointsOf(plan)
  if (joints.length === 0) return 0
  let sum = 0
  for (const j of joints) sum += landmarks[JOINT_INDEX[side][j]]?.visibility ?? 0
  return sum / joints.length
}

/** Sceglie il lato da disegnare; resta su quello attuale finché l'altro non è nettamente migliore. */
export function pickDrawSide(
  landmarks: NormalizedLandmark[],
  plan: SkeletonPlan,
  current: Side | null,
): Side {
  const left = sideScore(landmarks, plan, 'left')
  const right = sideScore(landmarks, plan, 'right')
  const best: Side = left >= right ? 'left' : 'right'
  if (current && current !== best) {
    const cur = current === 'left' ? left : right
    const other = best === 'left' ? left : right
    if (other - cur < SIDE_SWITCH_MARGIN) return current
  }
  return best
}

/** Disegna lo scheletro semplificato; ricorda il lato scelto tra un frame e l'altro. */
export class SkeletonPainter {
  private readonly plan: SkeletonPlan
  private side: Side | null = null

  constructor(plan: SkeletonPlan) {
    this.plan = plan
  }

  /** Pulisce sempre il canvas; con `landmarks = null` resta vuoto. */
  draw(ctx: CanvasRenderingContext2D, landmarks: NormalizedLandmark[] | null, colors: DrawColors) {
    const { width, height } = ctx.canvas
    ctx.clearRect(0, 0, width, height)
    if (!landmarks) {
      this.side = null
      return
    }

    const sides: Side[] = this.plan.sides === 'both' ? ['left', 'right'] : [(this.side = pickDrawSide(landmarks, this.plan, this.side))]
    const lineWidth = Math.max(2, width * 0.008)
    const radius = lineWidth * 1.8
    const seen = (i: number) => (landmarks[i]?.visibility ?? 0) >= MIN_DRAW_VISIBILITY

    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'
    ctx.lineWidth = lineWidth
    ctx.strokeStyle = colors.line
    ctx.beginPath()
    for (const side of sides) {
      for (const chain of this.plan.chains) {
        let pen = false
        for (const joint of chain) {
          const i = JOINT_INDEX[side][joint]
          if (!seen(i)) {
            pen = false
            continue
          }
          const x = landmarks[i].x * width
          const y = landmarks[i].y * height
          if (pen) ctx.lineTo(x, y)
          else ctx.moveTo(x, y)
          pen = true
        }
      }
    }
    ctx.stroke()

    ctx.fillStyle = colors.point
    ctx.beginPath()
    for (const side of sides) {
      for (const joint of this.plan.dots) {
        const i = JOINT_INDEX[side][joint]
        if (!seen(i)) continue
        const x = landmarks[i].x * width
        const y = landmarks[i].y * height
        ctx.moveTo(x + radius, y)
        ctx.arc(x, y, radius, 0, Math.PI * 2)
      }
    }
    ctx.fill()
  }
}
