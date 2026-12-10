import { useEffect, useState, type ReactNode } from 'react'

/** Anello di avanzamento animato (calorie del giorno, obiettivi...). Diventa rosso se si supera il massimo. */
export default function Ring({ value, max, size = 112, stroke = 11, children, label }: { value: number; max: number; size?: number; stroke?: number; children?: ReactNode; label?: string }) {
  const [ready, setReady] = useState(false)
  useEffect(() => {
    const id = requestAnimationFrame(() => setReady(true))
    return () => cancelAnimationFrame(id)
  }, [])

  const radius = (size - stroke) / 2
  const circumference = 2 * Math.PI * radius
  const ratio = max > 0 ? Math.min(1, value / max) : 0
  const over = max > 0 && value > max * 1.02

  return (
    <div className={'ring' + (over ? ' ring--over' : '')} style={{ width: size, height: size }} role="img" aria-label={label ?? `${Math.round(ratio * 100)}%`}>
      <svg viewBox={`0 0 ${size} ${size}`} width={size} height={size}>
        <defs>
          <linearGradient id="ring-grad" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="var(--accent)" />
            <stop offset="100%" stopColor="var(--accent2)" />
          </linearGradient>
        </defs>
        <circle className="ring__track" cx={size / 2} cy={size / 2} r={radius} fill="none" strokeWidth={stroke} />
        <circle
          className="ring__bar"
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={ready ? circumference * (1 - ratio) : circumference}
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
        />
      </svg>
      <div className="ring__center">{children}</div>
    </div>
  )
}
