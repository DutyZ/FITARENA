import { useEffect, useRef, useState } from 'react'

const reduced = () => typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

/** Un numero che "sale" fino al valore (e si ri-anima quando cambia). Con "meno movimento" compare subito. */
export default function CountUp({ value, duration = 900, format = (n: number) => String(Math.round(n)) }: { value: number; duration?: number; format?: (n: number) => string }) {
  const [shown, setShown] = useState(() => (reduced() ? value : 0))
  const from = useRef(shown)

  useEffect(() => {
    if (reduced()) {
      const id = requestAnimationFrame(() => setShown(value))
      return () => cancelAnimationFrame(id)
    }
    const start = performance.now()
    const begin = from.current
    let id = 0
    const tick = (now: number) => {
      const k = Math.min(1, (now - start) / duration)
      const eased = 1 - Math.pow(1 - k, 3) // rallenta in arrivo
      const current = begin + (value - begin) * eased
      from.current = current
      setShown(current)
      if (k < 1) id = requestAnimationFrame(tick)
    }
    id = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(id)
  }, [value, duration])

  return <span className="countup">{format(shown)}</span>
}
