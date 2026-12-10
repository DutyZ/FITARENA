// Dialogo con Gemini (API "Interactions" di Google), senza rete: costruisce la richiesta e legge la risposta.
// Usato dalla funzione analyze-meal e dallo script scripts/try-meal.ts; provato da supabase/tests/gemini.test.ts.
import { buildUserText, MEAL_JSON_SCHEMA, MealError, SYSTEM_PROMPT, type AnalyzeRequest } from './meal.ts'

export const GEMINI_URL = 'https://generativelanguage.googleapis.com/v1beta/interactions'

/** Modello predefinito (gratuito, legge le immagini). Si cambia con il segreto GEMINI_MODEL. */
export const DEFAULT_MODEL = 'gemini-4-hydrogen'

/**
 * Se il modello principale è sovraccarico (succede spesso con quelli appena usciti), si prova con questi,
 * nell'ordine. Si possono cambiare con il segreto GEMINI_FALLBACK_MODELS (nomi separati da virgola).
 */
export const FALLBACK_MODELS = ['gemini-3.8-flash', 'gemini-3.5-flash-lite']

/** La lista dei modelli da provare: il principale, poi i ripieghi, senza doppioni. */
export function modelChain(primary: string, fallbacksCsv?: string): string[] {
  const extra = fallbacksCsv === undefined ? FALLBACK_MODELS : fallbacksCsv.split(',').map((m) => m.trim()).filter(Boolean)
  return [...new Set([primary, ...extra])]
}

/**
 * Con questo errore ha senso riprovare con un altro modello: sovraccarico, limiti di richieste, errori del server,
 * modello inesistente. Con una chiave sbagliata o un blocco di sicurezza no (cambiare modello non serve).
 */
export function shouldTryNextModel(status: number, body: unknown): boolean {
  const code = isRecord(body) && isRecord(body.error) && typeof body.error.code === 'string' ? body.error.code : ''
  if (status === 401 || status === 403 || code === 'authentication' || code === 'permission_denied') return false
  if (code === 'safety' || code === 'prohibited_content' || code === 'jailbreak' || code === 'blocklist') return false
  return status === 404 || status === 408 || status === 429 || status >= 500 || ['service_unavailable', 'rate_limit_exceeded', 'quota_exceeded', 'too_many_requests'].includes(code)
}

/** "low": ragiona poco = risposta veloce. Per riconoscere un piatto non serve di più. */
export const THINKING_LEVEL = 'low'

export interface GeminiRequestBody {
  model: string
  input: ({ type: 'text'; text: string } | { type: 'image'; data: string; mime_type: string })[]
  response_format: { type: 'text'; mime_type: 'application/json'; schema: unknown }
  generation_config: { thinking_level: string }
}

/**
 * Richiesta per l'API di Gemini. Le istruzioni fisse stanno nello stesso testo della domanda
 * (così uso solo campi mostrati negli esempi ufficiali: testo + immagine in `input`).
 */
export function buildGeminiRequest(req: AnalyzeRequest, model: string = DEFAULT_MODEL): GeminiRequestBody {
  return {
    model,
    input: [
      { type: 'text', text: `${SYSTEM_PROMPT}\n\n---\n\n${buildUserText(req.correction, req.previous, req.description, req.image !== undefined)}` },
      // senza foto (solo descrizione scritta) c'è solo il testo
      ...(req.image !== undefined && req.mediaType !== undefined ? [{ type: 'image' as const, data: req.image, mime_type: req.mediaType }] : []),
    ],
    response_format: { type: 'text', mime_type: 'application/json', schema: MEAL_JSON_SCHEMA },
    generation_config: { thinking_level: THINKING_LEVEL },
  }
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)

/**
 * Il testo (JSON) scritto dal modello. Cerca nel punto documentato (steps → model_output → content → text)
 * e, per sicurezza, nelle forme semplificate `output_text` e `outputs`.
 */
export function extractGeminiText(response: unknown): string {
  if (!isRecord(response)) throw new MealError('bad_response', 'Risposta non valida.')
  if (response.status === 'failed' || response.status === 'cancelled') throw new MealError('bad_response', `Gemini: ${String(response.status)}`)
  if (response.status === 'incomplete') throw new MealError('bad_response', 'Risposta interrotta.')

  const texts: string[] = []
  const collect = (content: unknown) => {
    if (!Array.isArray(content)) return
    for (const part of content) if (isRecord(part) && part.type === 'text' && typeof part.text === 'string') texts.push(part.text)
  }
  for (const key of ['steps', 'outputs']) {
    const list = response[key]
    if (!Array.isArray(list)) continue
    for (const step of list) {
      if (!isRecord(step)) continue
      if (step.type === 'model_output' || step.type === 'text' || key === 'outputs') {
        if (step.type === 'text' && typeof step.text === 'string') texts.push(step.text)
        collect(step.content)
      }
    }
  }
  if (texts.length === 0 && typeof response.output_text === 'string') texts.push(response.output_text)

  const text = texts.join('').trim()
  if (text === '') throw new MealError('bad_response', 'Gemini non ha scritto nulla.')
  return text
}

/** Il JSON del modello, anche se avvolto in un blocco di codice ```json … ```. */
export function parseModelJson(text: string): unknown {
  const fenced = /^```(?:json)?\s*([\s\S]*?)\s*```$/i.exec(text.trim())
  try {
    return JSON.parse(fenced ? fenced[1] : text)
  } catch {
    throw new MealError('bad_response', 'La risposta non è JSON.')
  }
}

export type AppErrorCode = 'ai_not_configured' | 'ai_busy' | 'ai_refused' | 'ai_failed'

/** Da errore di Gemini (stato HTTP + corpo { error: { code, message } }) al codice mostrato nell'app. */
export function mapGeminiError(status: number, body: unknown): AppErrorCode {
  const code = isRecord(body) && isRecord(body.error) && typeof body.error.code === 'string' ? body.error.code : ''
  if (status === 401 || status === 403 || code === 'authentication' || code === 'permission_denied') return 'ai_not_configured'
  if (status === 429 || status === 503 || code === 'service_unavailable' || code === 'rate_limit_exceeded' || code === 'quota_exceeded' || code === 'too_many_requests') return 'ai_busy'
  if (code === 'safety' || code === 'prohibited_content' || code === 'jailbreak' || code === 'blocklist') return 'ai_refused'
  return 'ai_failed'
}
