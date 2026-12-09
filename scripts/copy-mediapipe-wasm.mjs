// Copia i file wasm di MediaPipe da node_modules a public/mediapipe/wasm,
// così l'app li serve da sé stessa (nessun CDN). Parte da solo dopo `npm install`.
import { cpSync, existsSync, mkdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const from = join(root, 'node_modules', '@mediapipe', 'tasks-vision', 'wasm')
const to = join(root, 'public', 'mediapipe', 'wasm')

if (!existsSync(from)) {
  console.log('[mediapipe] node_modules/@mediapipe/tasks-vision non trovato: salto la copia dei wasm')
  process.exit(0)
}
mkdirSync(to, { recursive: true })
cpSync(from, to, { recursive: true })
console.log('[mediapipe] file wasm copiati in public/mediapipe/wasm')
