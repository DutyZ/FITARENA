import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { applyTheme } from './applyTheme.ts'
import { AuthProvider } from './auth/AuthProvider.tsx'
import './index.css'
import './styles.game.css'
import './styles.plan.css'
import './styles.fx.css'
import App from './App.tsx'

applyTheme()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AuthProvider>
      <App />
    </AuthProvider>
  </StrictMode>,
)
