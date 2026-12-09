import type { CSSProperties } from 'react'

const COLORS = ['var(--accent)', 'var(--gold)', 'var(--flame)', 'var(--success)', '#ffffff']

/** Coriandoli in CSS. Posizioni "casuali" ma calcolate dall'indice: nessun Math.random nel render. */
export default function Confetti({ count = 40 }: { count?: number }) {
  return (
    <div className="confetti" aria-hidden="true">
      {Array.from({ length: count }, (_, i) => {
        const style = {
          '--x': `${(i * 37) % 100}%`,
          '--c': COLORS[i % COLORS.length],
          '--d': `${2.4 + ((i * 7) % 15) / 10}s`,
          '--delay': `${((i * 13) % 20) / 10}s`,
          '--r': `${(i * 47) % 360}deg`,
        } as CSSProperties
        return <span key={i} style={style} />
      })}
    </div>
  )
}
