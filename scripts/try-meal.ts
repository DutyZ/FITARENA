// Prova l'analisi di un piatto (da foto o da descrizione scritta) con la TUA chiave di Gemini, dal tuo computer, senza Supabase né app.
//   $env:GEMINI_API_KEY = "la-tua-chiave"
//   node scripts/try-meal.ts percorso\della\foto.jpg ["correzione, es. è risotto al formaggio"]
// Usa gli stessi file della funzione pubblicata (supabase/functions/_shared): se qui funziona, funziona anche là.
import { existsSync, readFileSync } from 'node:fs'
import { extname } from 'node:path'
import { buildGeminiRequest, DEFAULT_MODEL, extractGeminiText, GEMINI_URL, mapGeminiError, parseModelJson } from '../supabase/functions/_shared/gemini.ts'
import { parseMeal, parseRequest } from '../supabase/functions/_shared/meal.ts'

const [first, correction] = process.argv.slice(2)
const key = process.env.GEMINI_API_KEY
if (!first || !key) {
  console.error('Uso: $env:GEMINI_API_KEY = "…" ; node scripts/try-meal.ts foto.jpg ["correzione"]')
  console.error('  oppure: node scripts/try-meal.ts "un panino con salame, mozzarella e insalata" ["correzione"]')
  process.exit(1)
}

const types: Record<string, string> = { '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp' }
const model = process.env.GEMINI_MODEL ?? DEFAULT_MODEL
const isPhoto = extname(first) !== '' && types[extname(first).toLowerCase()] !== undefined && existsSync(first)

let request
if (isPhoto) {
  request = parseRequest({ image: readFileSync(first).toString('base64'), mediaType: types[extname(first).toLowerCase()], correction })
  console.log(`Modello: ${model} · foto: ${Math.round(readFileSync(first).length / 1024)} KB (l'app la riduce prima di inviarla)`)
} else {
  // non è una foto: lo tratto come descrizione scritta del pasto
  request = parseRequest({ description: first, correction })
  console.log(`Modello: ${model} · descrizione: «${first}»`)
}

const started = Date.now()
const response = await fetch(GEMINI_URL, {
  method: 'POST',
  headers: { 'x-goog-api-key': key, 'Content-Type': 'application/json' },
  body: JSON.stringify(buildGeminiRequest(request, model)),
})
const raw: unknown = await response.json().catch(() => null)
console.log(`Risposta in ${((Date.now() - started) / 1000).toFixed(1)} s, stato HTTP ${response.status}`)

if (!response.ok) {
  console.error(`Errore (${mapGeminiError(response.status, raw)}):`, JSON.stringify(raw, null, 2))
  process.exit(1)
}
try {
  console.log(JSON.stringify(parseMeal(parseModelJson(extractGeminiText(raw))), null, 2))
} catch (e) {
  console.error('La risposta non è nel formato atteso:', e instanceof Error ? e.message : e)
  console.error(JSON.stringify(raw, null, 2).slice(0, 2000))
  process.exit(1)
}
