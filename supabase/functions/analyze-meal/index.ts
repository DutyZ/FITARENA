// Funzione di Supabase (Edge Function, gira su Deno): riceve la foto di un piatto, la fa guardare a Gemini
// (Google) e restituisce nome, grammi e calorie stimati. La chiave di Gemini sta SOLO qui (segreto del
// server), mai nell'app. La foto non viene salvata da nessuna parte.
//
// Deploy: vedi docs/FOTO-PASTI.md
import { createClient } from 'npm:@supabase/supabase-js@2'
import { buildGeminiRequest, DEFAULT_MODEL, extractGeminiText, GEMINI_URL, mapGeminiError, modelChain, parseModelJson, shouldTryNextModel } from '../_shared/gemini.ts'
import { MealError, parseMeal, parseRequest } from '../_shared/meal.ts'

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

const json = (status: number, body: Record<string, unknown>) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } })

/** Modello principale (segreto GEMINI_MODEL) e, se è sovraccarico, i ripieghi (segreto GEMINI_FALLBACK_MODELS, separati da virgola). */
const MODELS = modelChain(Deno.env.get('GEMINI_MODEL') ?? DEFAULT_MODEL, Deno.env.get('GEMINI_FALLBACK_MODELS') ?? undefined)

/** Dopo quanto tempo rinunciare (ms): meglio un errore chiaro che un'attesa infinita. */
const TIMEOUT_MS = 40_000

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS })
  if (req.method !== 'POST') return json(405, { error: 'bad_request' })

  const apiKey = Deno.env.get('GEMINI_API_KEY')
  if (!apiKey) return json(500, { error: 'ai_not_configured' })

  // 1) Chi è? Lavoro con il login dell'utente, così il database applica i suoi limiti.
  const auth = req.headers.get('Authorization') ?? ''
  const supabase = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, {
    global: { headers: { Authorization: auth } },
  })

  // 2) Controllo la richiesta
  let request
  try {
    request = parseRequest(await req.json())
  } catch (e) {
    return json(400, { error: e instanceof MealError ? e.code : 'bad_request' })
  }

  // 3) Limite di analisi (e verifica che sia un utente vero, non solo la chiave pubblica)
  const { error: quotaError } = await supabase.rpc('consume_ai_quota')
  if (quotaError) {
    const message = quotaError.message ?? ''
    if (message.includes('ai_rate_limited')) return json(429, { error: 'ai_rate_limited' })
    if (message.includes('not_authenticated') || message.includes('permission denied')) return json(401, { error: 'not_authenticated' })
    console.error('[analyze-meal] quota', quotaError)
    return json(500, { error: 'ai_failed' })
  }

  // 4) Gemini stima il pasto. Se il modello è sovraccarico (503) o non risponde, provo il successivo.
  try {
    let failure: { status: number; raw: unknown } | null = null
    for (const model of MODELS) {
      const started = Date.now()
      let response: Response
      try {
        response = await fetch(GEMINI_URL, {
          method: 'POST',
          headers: { 'x-goog-api-key': apiKey, 'Content-Type': 'application/json' },
          body: JSON.stringify(buildGeminiRequest(request, model)),
          signal: AbortSignal.timeout(TIMEOUT_MS),
        })
      } catch (e) {
        console.error('[analyze-meal] gemini rete/tempo scaduto', model, String(e))
        failure = { status: 504, raw: null }
        continue
      }

      const raw: unknown = await response.json().catch(() => null)
      if (response.ok) {
        const meal = parseMeal(parseModelJson(extractGeminiText(raw)))
        return json(200, { meal })
      }
      console.error('[analyze-meal] gemini', model, response.status, `${Date.now() - started}ms`, JSON.stringify(raw)?.slice(0, 400))
      failure = { status: response.status, raw }
      if (!shouldTryNextModel(response.status, raw)) break
    }

    const code = failure ? mapGeminiError(failure.status, failure.raw) : 'ai_failed'
    // sovraccarico o tempo scaduto: all'utente dico "riprova tra poco", non "foto sfocata"
    const shown = failure?.status === 504 ? 'ai_busy' : code
    return json(shown === 'ai_busy' ? 503 : shown === 'ai_refused' ? 422 : 502, { error: shown })
  } catch (e) {
    if (e instanceof MealError) return json(e.code === 'not_food' ? 422 : 502, { error: e.code === 'not_food' ? 'not_food' : 'ai_failed' })
    console.error('[analyze-meal]', e)
    return json(502, { error: 'ai_failed' })
  }
})
