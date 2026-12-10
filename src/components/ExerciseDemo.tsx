import { useEffect, useState } from 'react'
import { demoFor, figureOf, poseAt, videoSearchUrl, VIEW, type Demo, type Figure } from '../exercises/demos.ts'

const reduced = () => typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

function Limb({ points }: { points: readonly (readonly [number, number] | undefined)[] }) {
  const pts = points.filter((p): p is readonly [number, number] => p !== undefined)
  return <polyline className="demo__limb" points={pts.map((p) => `${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(' ')} />
}

/** Il disegno di una pose (omino stilizzato visto di profilo). */
export function FigureSvg({ figure, ghost }: { figure: Figure; ghost?: boolean }) {
  return (
    <g className={ghost ? 'demo__figure demo__figure--ghost' : 'demo__figure'}>
      <Limb points={[figure.shoulder, figure.hip]} />
      <Limb points={[figure.shoulder, figure.elbow, figure.wrist]} />
      <Limb points={[figure.hip, figure.knee, figure.ankle]} />
      {figure.ankle2 && <Limb points={[figure.hip, figure.knee2, figure.ankle2]} />}
      <circle className="demo__head" cx={figure.head[0]} cy={figure.head[1]} r="4.6" />
      <circle className="demo__joint" cx={figure.hip[0]} cy={figure.hip[1]} r="1.8" />
    </g>
  )
}

/** Esempio animato di un esercizio: un omino che ripete il movimento, con la spiegazione sotto e un link a un video. */
export default function ExerciseDemo({ exerciseId, title, compact = false, still }: { exerciseId: string; title?: string; compact?: boolean; still?: number }) {
  const demo = demoFor(exerciseId)
  if (!demo) return <VideoLink title={title ?? exerciseId} />
  return <Animated demo={demo} title={title} compact={compact} still={still} />
}

function Animated({ demo, title, compact, still }: { demo: Demo; title?: string; compact: boolean; still?: number }) {
  const [ms, setMs] = useState(still ?? 0)
  const stopped = still !== undefined || reduced()

  useEffect(() => {
    if (stopped) return
    let id = 0
    const start = performance.now()
    const tick = (now: number) => {
      setMs(now - start)
      id = requestAnimationFrame(tick)
    }
    id = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(id)
  }, [stopped])

  const figure = figureOf(demo, poseAt(demo, ms))
  const start = figureOf(demo, demo.frames[0])
  const end = figureOf(demo, demo.frames[Math.min(1, demo.frames.length - 1)])

  return (
    <figure className={'demo' + (compact ? ' demo--compact' : '')}>
      <svg viewBox={`0 0 ${VIEW.width} ${VIEW.height}`} role="img" aria-label={`Esempio: ${demo.title}`}>
        <line className="demo__floor" x1="4" x2={VIEW.width - 4} y1={VIEW.floor + 1} y2={VIEW.floor + 1} />
        {/* le due pose estreme, in trasparenza: si capisce da dove a dove si muove */}
        <FigureSvg figure={start} ghost />
        <FigureSvg figure={end} ghost />
        <FigureSvg figure={figure} />
      </svg>
      {!compact && <figcaption>{demo.caption}</figcaption>}
      <VideoLink title={title ?? demo.title} />
    </figure>
  )
}

/** "Guarda un video": apre su YouTube la ricerca dell'esercizio (nessun video ospitato da noi). */
export function VideoLink({ title }: { title: string }) {
  return (
    <a className="demo__video" href={videoSearchUrl(title)} target="_blank" rel="noopener noreferrer">
      ▶ Guarda un video
    </a>
  )
}
