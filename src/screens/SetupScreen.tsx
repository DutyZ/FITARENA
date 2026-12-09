import Logo from '../components/Logo.tsx'

/** Mostrata finché manca il file .env: spiega cosa fare e permette di provare gli allenamenti senza salvare. */
export default function SetupScreen({ onGuest }: { onGuest: () => void }) {
  return (
    <main className="auth">
      <h1 className="auth__logo">
        <Logo size={52} />
      </h1>
      <div className="notice" role="status">
        <strong>Manca la configurazione di Supabase</strong>
        <p>Per accedere, salvare gli allenamenti e vedere le classifiche serve un progetto Supabase.</p>
        <ol>
          <li>
            Segui la guida <code>docs/SUPABASE.md</code> (circa 15 minuti).
          </li>
          <li>
            Copia <code>.env.example</code> in <code>.env</code> e inserisci le due chiavi.
          </li>
          <li>
            Riavvia <code>npm run dev</code>.
          </li>
        </ol>
      </div>
      <button type="button" className="btn btn--ghost" onClick={onGuest}>
        Prova gli allenamenti senza salvare
      </button>
    </main>
  )
}
