import type { WeightPoint } from '../plan/api.ts'

const W = 320
const H = 120
const PAD = { top: 10, right: 10, bottom: 18, left: 34 }

const shortDate = new Intl.DateTimeFormat('it-IT', { day: 'numeric', month: 'short' })

/** Grafico semplice del peso nel tempo, con la linea tratteggiata dell'obiettivo. */
export default function WeightChart({ points, target }: { points: WeightPoint[]; target: number }) {
  if (points.length < 2) {
    return (
      <p className="muted">
        {points.length === 0 ? 'Ancora nessuna misura.' : `Per ora una sola misura: ${points[0].weight_kg} kg.`} Registra il peso ogni tanto (meglio sempre alla stessa ora) e qui vedrai la curva.
      </p>
    )
  }
  const times = points.map((p) => new Date(`${p.day}T00:00:00`).getTime())
  const t0 = times[0]
  const t1 = times[times.length - 1]
  const weights = points.map((p) => p.weight_kg)
  const lo = Math.min(...weights, target) - 1
  const hi = Math.max(...weights, target) + 1
  const x = (t: number) => PAD.left + ((t - t0) / Math.max(1, t1 - t0)) * (W - PAD.left - PAD.right)
  const y = (kg: number) => PAD.top + (1 - (kg - lo) / (hi - lo)) * (H - PAD.top - PAD.bottom)
  const line = points.map((p, i) => `${i === 0 ? 'M' : 'L'}${x(times[i]).toFixed(1)},${y(p.weight_kg).toFixed(1)}`).join(' ')
  const last = points[points.length - 1]

  return (
    <figure className="wchart">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Peso da ${weights[0]} a ${last.weight_kg} chili, obiettivo ${target}`}>
        <line className="wchart__target" x1={PAD.left} x2={W - PAD.right} y1={y(target)} y2={y(target)} />
        <text x={PAD.left - 4} y={y(target) + 3} textAnchor="end" className="wchart__label">
          {target}
        </text>
        <path d={line} className="wchart__line" fill="none" />
        <circle cx={x(t1)} cy={y(last.weight_kg)} r="3.5" className="wchart__dot" />
        <text x={x(t1)} y={y(last.weight_kg) - 7} textAnchor="end" className="wchart__label wchart__label--now">
          {last.weight_kg}
        </text>
        <text x={PAD.left} y={H - 4} className="wchart__label">
          {shortDate.format(new Date(t0))}
        </text>
        <text x={W - PAD.right} y={H - 4} textAnchor="end" className="wchart__label">
          {shortDate.format(new Date(t1))}
        </text>
      </svg>
      <figcaption className="muted">Linea tratteggiata: il tuo obiettivo.</figcaption>
    </figure>
  )
}
