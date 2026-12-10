// ─────────────────────────────────────────────────────────────
// TEMA DI FITARENA — l'unico file da toccare per cambiare i colori.
// Questi valori diventano variabili CSS (--bg, --accent, ...) all'avvio
// e alimentano anche manifest PWA e barra del browser.
// (Le icone in public/icons sono immagini: se cambi --bg o il logo,
//  rigenerale con `npm run icons`.)
// ─────────────────────────────────────────────────────────────
export const theme = {
  bg: '#0b0f14', // sfondo app
  surface: '#141a22', // card, barra di navigazione
  surface2: '#1c2430', // elementi in rilievo
  border: '#273140', // bordi sottili
  text: '#f2f5f8', // testo principale
  textMuted: '#8b97a8', // testo secondario
  accent: '#c6ff3d', // colore principale (verde lime)
  accentText: '#0b0f14', // testo sopra l'accento
  accentDeep: '#7fc400', // accento più scuro (sfumature, barre, ombre dei pulsanti)
  accent2: '#2de2e6', // secondo colore (azzurro elettrico): sfumature, anelli, evidenze
  accent3: '#9b6bff', // terzo colore (viola): bagliori e dettagli
  success: '#3ddc84', // ripetizione valida
  danger: '#ff5a5f', // ripetizione sbagliata
  flame: '#ff8a1f', // serie giornaliera (fiamma)
  gold: '#ffd24a', // podio: primo posto
  silver: '#cfd8e3', // podio: secondo posto
  bronze: '#e08a4f', // podio: terzo posto
} as const

export type ThemeColors = typeof theme
