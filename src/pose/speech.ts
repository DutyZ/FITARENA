// Voce durante l'allenamento (sintesi vocale del telefono: niente file audio, niente rete).

const KEY = 'fitarena.voice'

export const speechSupported = (): boolean => typeof window !== 'undefined' && 'speechSynthesis' in window

/** La voce è accesa? Di default sì (si spegne dal pulsante e la scelta resta). */
export function voiceEnabled(): boolean {
  try {
    return localStorage.getItem(KEY) !== 'off'
  } catch {
    return true
  }
}

export function setVoiceEnabled(on: boolean) {
  try {
    localStorage.setItem(KEY, on ? 'on' : 'off')
  } catch {
    // modalità privata: la scelta vale solo finché l'app resta aperta
  }
  if (!on) stopSpeaking()
}

/** Dice una frase in italiano. La frase nuova interrompe quella vecchia: il numero giusto, subito. */
export function say(text: string) {
  if (!speechSupported() || !voiceEnabled()) return
  const synth = window.speechSynthesis
  synth.cancel()
  const utterance = new SpeechSynthesisUtterance(text)
  utterance.lang = 'it-IT'
  utterance.rate = 1.1
  synth.speak(utterance)
}

/** Chiamala da un tocco dell'utente: Safari su iPhone altrimenti non fa parlare l'app più tardi. */
export function unlockSpeech() {
  if (!speechSupported()) return
  const silent = new SpeechSynthesisUtterance(' ')
  silent.volume = 0
  window.speechSynthesis.speak(silent)
}

export function stopSpeaking() {
  if (speechSupported()) window.speechSynthesis.cancel()
}
