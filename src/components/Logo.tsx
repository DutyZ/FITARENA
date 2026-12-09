import logoUrl from '../assets/logo.svg'

/** Logo dell'app: l'immagine è src/assets/logo.svg (sostituiscila con il tuo). */
export default function Logo({ size = 40, wordmark = true }: { size?: number; wordmark?: boolean }) {
  return (
    <span className="logo">
      <img src={logoUrl} alt={wordmark ? '' : 'FitArena'} height={size} />
      {wordmark && <span className="logo__word">FitArena</span>}
    </span>
  )
}
