import { useState } from 'react'
import { useAuth } from './auth/context.ts'
import BottomNav, { type TabId } from './components/BottomNav.tsx'
import InviteAccept from './components/InviteAccept.tsx'
import PendingSync from './components/PendingSync.tsx'
import TutorialGate from './components/TutorialGate.tsx'
import WellnessClaim from './components/WellnessClaim.tsx'
import Allenamento from './screens/Allenamento.tsx'
import AuthScreen from './screens/AuthScreen.tsx'
import Classifica, { type ClassificaView } from './screens/Classifica.tsx'
import Home from './screens/Home.tsx'
import Piano from './screens/Piano.tsx'
import type { ExerciseId } from './exercises/index.ts'
import Profilo from './screens/Profilo.tsx'
import RecoveryScreen from './screens/RecoveryScreen.tsx'
import SetupScreen from './screens/SetupScreen.tsx'

export default function App() {
  const { status, recovering } = useAuth()
  const [tab, setTab] = useState<TabId>('home')
  const [exercise, setExercise] = useState<ExerciseId>('pushup')
  const [classificaView, setClassificaView] = useState<ClassificaView>('board')
  // Senza .env si può comunque provare l'allenamento (senza salvare)
  const [guest, setGuest] = useState(false)

  if (status === 'loading') {
    return (
      <div className="app app--center">
        <p className="cam__loading">
          <span className="spinner" aria-hidden="true" />
          Carico…
        </p>
      </div>
    )
  }
  if (status === 'unconfigured' && !guest) return <SetupScreen onGuest={() => setGuest(true)} />
  if (status === 'signed-out') return <AuthScreen />
  if (recovering) return <RecoveryScreen />

  return (
    <div className="app app--shell">
      <PendingSync />
      <WellnessClaim />
      <InviteAccept />
      <TutorialGate />
      <main className="app__content">
        {tab === 'home' && (
          <Home
            onTrain={() => setTab('allenamento')}
            onOpenPlan={() => setTab('piano')}
            onOpenRecap={() => {
              setClassificaView('recap')
              setTab('classifica')
            }}
          />
        )}
        {tab === 'allenamento' && <Allenamento exercise={exercise} onExerciseChange={setExercise} />}
        {tab === 'piano' && (
          <Piano
            onStart={(e) => {
              setExercise(e)
              setTab('allenamento')
            }}
          />
        )}
        {tab === 'classifica' && <Classifica view={classificaView} onViewChange={setClassificaView} />}
        {tab === 'profilo' && <Profilo />}
      </main>
      <BottomNav active={tab} onChange={setTab} />
    </div>
  )
}
