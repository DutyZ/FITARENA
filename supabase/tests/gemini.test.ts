import { describe, expect, it } from 'vitest'
import {
  buildGeminiRequest,
  DEFAULT_MODEL,
  extractGeminiText,
  FALLBACK_MODELS,
  mapGeminiError,
  modelChain,
  parseModelJson,
  shouldTryNextModel,
  THINKING_LEVEL,
} from '../functions/_shared/gemini.ts'
import { MEAL_JSON_SCHEMA, MealError, parseRequest, SYSTEM_PROMPT } from '../functions/_shared/meal.ts'

const request = parseRequest({ image: 'A'.repeat(200), mediaType: 'image/jpeg' })

describe('buildGeminiRequest', () => {
  it('testo + immagine in input, schema JSON e ragionamento ridotto', () => {
    const body = buildGeminiRequest(request)
    expect(body.model).toBe(DEFAULT_MODEL)
    expect(body.input).toHaveLength(2)
    expect(body.input[0]).toMatchObject({ type: 'text' })
    expect(body.input[1]).toEqual({ type: 'image', data: 'A'.repeat(200), mime_type: 'image/jpeg' })
    expect(body.response_format).toEqual({ type: 'text', mime_type: 'application/json', schema: MEAL_JSON_SCHEMA })
    expect(body.generation_config).toEqual({ thinking_level: THINKING_LEVEL })
  })

  it('le istruzioni fisse stanno nel testo (nessun campo extra non verificato)', () => {
    const body = buildGeminiRequest(request)
    expect(Object.keys(body).sort()).toEqual(['generation_config', 'input', 'model', 'response_format'])
    expect((body.input[0] as { text: string }).text).toContain(SYSTEM_PROMPT)
  })

  it('con una correzione il testo contiene correzione e stima precedente', () => {
    const fixed = parseRequest({ image: 'A'.repeat(200), mediaType: 'image/png', correction: 'è risotto al formaggio', previous: { name: 'Risotto allo zafferano' } })
    const text = (buildGeminiRequest(fixed, 'altro-modello').input[0] as { text: string }).text
    expect(text).toContain('risotto al formaggio')
    expect(text).toContain('Risotto allo zafferano')
    expect(buildGeminiRequest(fixed, 'altro-modello').model).toBe('altro-modello')
  })

  it('lo schema è serializzabile in JSON senza perdite', () => {
    expect(JSON.parse(JSON.stringify(buildGeminiRequest(request))).response_format.schema).toEqual(JSON.parse(JSON.stringify(MEAL_JSON_SCHEMA)))
  })
})

describe('extractGeminiText', () => {
  const json = '{"is_food":true}'

  it('forma documentata: steps → model_output → content → text', () => {
    const r = { status: 'completed', steps: [{ type: 'model_output', content: [{ type: 'text', text: json }] }] }
    expect(extractGeminiText(r)).toBe(json)
  })

  it('ignora i passi di ragionamento e unisce i pezzi di testo', () => {
    const r = {
      status: 'completed',
      steps: [
        { type: 'thought', content: [{ type: 'text', text: 'penso…' }] },
        { type: 'model_output', content: [{ type: 'text', text: '{"a":' }, { type: 'text', text: '1}' }] },
      ],
    }
    expect(extractGeminiText(r)).toBe('{"a":1}')
  })

  it('accetta anche la scorciatoia output_text', () => {
    expect(extractGeminiText({ status: 'completed', output_text: json })).toBe(json)
  })

  it('stato fallito, incompleto o risposta vuota = errore', () => {
    expect(() => extractGeminiText({ status: 'failed' })).toThrow(MealError)
    expect(() => extractGeminiText({ status: 'incomplete', steps: [] })).toThrow(MealError)
    expect(() => extractGeminiText({ status: 'completed', steps: [] })).toThrow(MealError)
    expect(() => extractGeminiText(null)).toThrow(MealError)
    expect(() => extractGeminiText('testo')).toThrow(MealError)
  })
})

describe('parseModelJson', () => {
  it('legge JSON normale e JSON dentro un blocco di codice', () => {
    expect(parseModelJson('{"a":1}')).toEqual({ a: 1 })
    expect(parseModelJson('```json\n{"a":1}\n```')).toEqual({ a: 1 })
    expect(parseModelJson('```\n{"a":2}\n```')).toEqual({ a: 2 })
  })

  it('testo che non è JSON = errore', () => {
    expect(() => parseModelJson('ecco il piatto: risotto')).toThrow(MealError)
  })
})

describe('mapGeminiError', () => {
  const err = (code: string) => ({ error: { code, message: 'x' } })

  it('chiave mancante/sbagliata/senza permessi → non configurato', () => {
    expect(mapGeminiError(401, err('authentication'))).toBe('ai_not_configured')
    expect(mapGeminiError(403, err('permission_denied'))).toBe('ai_not_configured')
    expect(mapGeminiError(400, err('authentication'))).toBe('ai_not_configured')
  })

  it('limiti di richieste → servizio occupato', () => {
    expect(mapGeminiError(429, err('rate_limit_exceeded'))).toBe('ai_busy')
    expect(mapGeminiError(429, err('quota_exceeded'))).toBe('ai_busy')
    expect(mapGeminiError(429, null)).toBe('ai_busy')
  })

  it('blocchi di sicurezza → rifiutata', () => {
    expect(mapGeminiError(400, err('safety'))).toBe('ai_refused')
    expect(mapGeminiError(400, err('prohibited_content'))).toBe('ai_refused')
  })

  it('tutto il resto → errore generico', () => {
    expect(mapGeminiError(500, err('internal'))).toBe('ai_failed')
    expect(mapGeminiError(400, err('invalid_request'))).toBe('ai_failed')
    expect(mapGeminiError(502, 'testo')).toBe('ai_failed')
  })
})

describe('richiesta solo testo (senza foto)', () => {
  const textOnly = parseRequest({ description: 'un panino con salame, mozzarella e insalata' })

  it('un solo elemento: il testo, con la descrizione dentro', () => {
    const body = buildGeminiRequest(textOnly)
    expect(body.input).toHaveLength(1)
    expect(body.input[0]).toMatchObject({ type: 'text' })
    expect((body.input[0] as { text: string }).text).toContain('panino con salame')
    expect((body.input[0] as { text: string }).text).toContain(SYSTEM_PROMPT)
  })

  it('stesso schema di risposta e ragionamento ridotto', () => {
    const body = buildGeminiRequest(textOnly)
    expect(body.response_format.schema).toEqual(MEAL_JSON_SCHEMA)
    expect(body.generation_config).toEqual({ thinking_level: THINKING_LEVEL })
    expect(Object.keys(body).sort()).toEqual(['generation_config', 'input', 'model', 'response_format'])
  })

  it('con foto e descrizione: testo + immagine', () => {
    const both = parseRequest({ image: 'A'.repeat(200), mediaType: 'image/jpeg', description: 'pasta al sugo' })
    const body = buildGeminiRequest(both)
    expect(body.input.map((i) => i.type)).toEqual(['text', 'image'])
    expect((body.input[0] as { text: string }).text).toContain('pasta al sugo')
  })
})

describe('modelli di ripiego quando uno è sovraccarico', () => {
  it('catena: principale, poi i ripieghi, senza doppioni', () => {
    expect(modelChain('a', 'b, c ,a')).toEqual(['a', 'b', 'c'])
    expect(modelChain('a', '')).toEqual(['a'])
    expect(modelChain('a')).toEqual(['a', ...FALLBACK_MODELS])
  })

  it('con questi errori si prova il modello successivo', () => {
    const busy = { error: { code: 'service_unavailable' } }
    expect(shouldTryNextModel(503, busy)).toBe(true)
    expect(shouldTryNextModel(429, null)).toBe(true)
    expect(shouldTryNextModel(500, null)).toBe(true)
    expect(shouldTryNextModel(404, null)).toBe(true)
  })

  it('con chiave sbagliata o contenuto bloccato no: cambiare modello non serve', () => {
    expect(shouldTryNextModel(401, null)).toBe(false)
    expect(shouldTryNextModel(403, null)).toBe(false)
    expect(shouldTryNextModel(400, { error: { code: 'safety' } })).toBe(false)
    expect(shouldTryNextModel(400, null)).toBe(false)
  })

  it('il 503 "ad alta richiesta" è "servizio occupato", non "foto da rifare"', () => {
    expect(mapGeminiError(503, { error: { code: 'service_unavailable' } })).toBe('ai_busy')
  })
})
