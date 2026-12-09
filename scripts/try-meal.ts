// Prova l'analisi di un piatto con la TUA chiave di Gemini, dal tuo computer, senza Supabase né app.
//   $env:GEMINI_API_KEY = "la-tua-chiave"
//   node scripts/try-meal.ts percorso\della\foto.jpg ["correzione, es. è risotto al formaggio"]
// Usa gli stessi file della funzione pubblicata (supabase/functions/_shared): se qui funziona, funziona anche là.
import { readFileSync } from 'node:fs'
import { extname } from 'node:path'
import { buildGeminiRequest, DEFAULT_MODEL, extractGeminiText, GEMINI_URL, mapGeminiError, parseModelJson } from '../supabase/functions/_shared/gemini.ts'
import { parseMeal, parseRequest } from '../supabase/functions/_shared/meal.ts'

const [file, correction] = process.argv.slice(2)
const key = process.env.GEMINI_API_KEY
if (!file || !key) {
  console.error('Uso: $env:GEMINI_API_KEY = "…" ; node scripts/try-meal.ts foto.jpg ["correzione"]')
  process.exit(1)
}

const types: Record<string, string> = { '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp' }
const mediaType = types[extname(file).toLowerCase()]
if (!mediaType) {
  console.error('Usa una foto .jpg, .png o .webp')
  process.exit(1)
}

const model = process.env.GEMINI_MODEL ?? DEFAULT_MODEL
const request = parseRequest({ image: readFileSync(file).toString('base64'), mediaType, correction })
console.log(`Modello: ${model} · foto: ${Math.round(readFileSync(file).length / 1024)} KB (l'app la riduce prima di inviarla)`)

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
