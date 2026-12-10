import logoUrl from '../assets/logo.svg'
import validrepUrl from '../assets/logo-validrep.svg'
import { APP_NAME, IS_PUBLIC } from '../edition.ts'

/** Logo dell'app: l'immagine è src/assets/logo.svg (sostituiscila con il tuo). */
export default function Logo({ size = 40, wordmark = true }: { size?: number; wordmark?: boolean }) {
  return (
    <span className="logo">
      <img src={IS_PUBLIC ? validrepUrl : logoUrl} alt={wordmark ? '' : APP_NAME} height={size} />
      {wordmark && <span className="logo__word">{APP_NAME}</span>}
    </span>
  )
}
