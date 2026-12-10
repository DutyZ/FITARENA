import { useAuth } from '../auth/context.ts'
import Logo from '../components/Logo.tsx'
import NewPasswordForm from '../components/NewPasswordForm.tsx'

/** Mostrata a chi arriva dal link "password dimenticata": sceglie la nuova password e poi entra. */
export default function RecoveryScreen() {
  const { signOut } = useAuth()
  return (
    <main className="auth">
      <h1 className="auth__logo">
        <Logo size={52} />
      </h1>
      <p className="auth__tagline">Scegli la tua nuova password.</p>
      <NewPasswordForm />
      <button type="button" className="btn btn--ghost" onClick={() => void signOut()}>
        Annulla
      </button>
    </main>
  )
}
