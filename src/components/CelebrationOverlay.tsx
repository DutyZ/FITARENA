import { createPortal } from 'react-dom'
import type { Celebration } from '../game/celebrations.ts'
import Confetti from './Confetti.tsx'

interface Props {
  item: Celebration
  /** true se dopo questa ce n'è un'altra */
  hasNext: boolean
  onNext: () => void
}

/**
 * Festa a schermo intero: nuovo livello oppure nuovo badge.
 * Va nel <body> (portal): dentro una schermata con animazioni `transform`, "fixed" non coprirebbe tutto lo schermo.
 */
export default function CelebrationOverlay({ item, hasNext, onNext }: Props) {
  return createPortal(
    <div className="celebrate" role="dialog" aria-modal="true" aria-label={item.kind === 'level' ? 'Nuovo livello' : 'Nuovo badge'}>
      <Confetti count={item.kind === 'level' ? 48 : 30} />
      <div className="celebrate__card">
        {item.kind === 'level' ? (
          <>
            <span className="celebrate__kicker">Livello superato!</span>
            <p className="celebrate__big">{item.level}</p>
            <p className="celebrate__name">{item.name}</p>
            <p className="celebrate__text">Continua così: il prossimo livello ti aspetta.</p>
          </>
        ) : (
          <>
            <span className="celebrate__kicker">Nuovo badge!</span>
            <span className="celebrate__icon" aria-hidden="true">
              {item.badge.icon}
            </span>
            <p className="celebrate__name">{item.badge.name}</p>
            <p className="celebrate__text">{item.badge.description}</p>
          </>
        )}
        <button type="button" className="btn" onClick={onNext} autoFocus>
          {hasNext ? 'Avanti' : 'Fantastico!'}
        </button>
      </div>
    </div>,
    document.body,
  )
}
