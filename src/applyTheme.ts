import { theme } from './theme.ts'

const toKebab = (s: string) => s.replace(/[A-Z]/g, (m) => '-' + m.toLowerCase())

/** Trasforma i colori di theme.ts in variabili CSS (--bg, --text-muted, ...). */
export function applyTheme(root: HTMLElement = document.documentElement) {
  for (const [key, value] of Object.entries(theme)) {
    root.style.setProperty(`--${toKebab(key)}`, value)
  }
}
