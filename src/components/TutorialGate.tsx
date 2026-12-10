import { useCallback, useEffect, useState } from 'react'
import { useAuth } from '../auth/context.ts'
import { completeTutorial, fetchTutorialDone } from '../game/api.ts'
import { markTutorialDoneHere, TUTORIAL_VERSION, tutorialDoneHere } from '../tutorial/steps.ts'
import Tutorial from './Tutorial.tsx'

/**
 * Mostra il tutorial a chi non l'ha ancora fatto (anche a chi aveva già un account): una volta sola per account.
 * Se il server non risponde (rete assente, database non ancora aggiornato) non blocca nessuno.
 */
export default function TutorialGate() {
  const { user } = useAuth()
  const userId = user?.id ?? null
  const [show, setShow] = useState(false)

  useEffect(() => {
    if (!userId || tutorialDoneHere(userId)) return
    let cancelled = false
    fetchTutorialDone(TUTORIAL_VERSION)
      .then((done) => {
        if (cancelled) return
        if (done) markTutorialDoneHere(userId)
        else setShow(true)
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [userId])

  const finish = useCallback(() => {
    if (userId) markTutorialDoneHere(userId)
    setShow(false)
    void completeTutorial(TUTORIAL_VERSION).catch(() => {})
  }, [userId])

  return show ? <Tutorial onDone={finish} /> : null
}
