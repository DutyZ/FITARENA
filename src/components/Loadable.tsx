import type { ReactNode } from 'react'
import type { AsyncState } from '../game/useAsync.ts'

/** Mostra caricamento / errore (con "Riprova") / contenuto per una richiesta di useAsync. */
export default function Loadable<T>({ state, children }: { state: AsyncState<T>; children: (data: T) => ReactNode }) {
  if (state.data !== null) return <>{children(state.data)}</>
  if (state.error) {
    return (
      <div className="notice notice--bad" role="alert">
        <strong>Non riesco a caricare i dati</strong>
        <p>{state.error}</p>
        <button type="button" className="btn btn--small" onClick={state.reload}>
          Riprova
        </button>
      </div>
    )
  }
  return (
    <div className="skeleton" role="status" aria-busy="true">
      <span className="skeleton__line skeleton__line--wide" />
      <span className="skeleton__line" />
      <span className="skeleton__line skeleton__line--short" />
      <span className="sr-only">Carico…</span>
    </div>
  )
}
