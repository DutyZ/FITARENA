import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { applyTheme } from './applyTheme.ts'
import { AuthProvider } from './auth/AuthProvider.tsx'
import './index.css'
import './styles.game.css'
import './styles.plan.css'
import './styles.fx.css'
import './styles.coach.css'
import './styles.desktop.css'
import { captureInviteFromUrl } from './game/invite.ts'
import App from './App.tsx'

applyTheme()
// Se l'indirizzo è un link d'invito (?invite=...), lo ricordo: resta valido anche dopo registrazione e accesso
captureInviteFromUrl()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AuthProvider>
      <App />
    </AuthProvider>
  </StrictMode>,
)
