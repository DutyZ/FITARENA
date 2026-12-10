import { describe, expect, it } from 'vitest'
import { enqueue, flushQueue, isRetryableCode, MAX_PENDING, readQueue, type PendingWorkout, type Store } from './offlineQueue.ts'

function memoryStore(initial?: string): Store & { raw: () => string | null } {
  let value: string | null = initial ?? null
  return { getItem: () => value, setItem: (_k, v) => void (value = v), raw: () => value }
}

const w = (n: number): PendingWorkout => ({ clientId: `id-${n}`, exercise: 'pushup', validReps: 10, rejectedReps: 1, seconds: 60, queuedAt: n })
const retry = (e: unknown) => e instanceof Error && e.message === 'rete'

describe('coda degli allenamenti', () => {
  it('aggiunge e rilegge, senza doppioni dello stesso codice', () => {
    const s = memoryStore()
    expect(enqueue(w(1), s)).toBe(true)
    expect(enqueue(w(2), s)).toBe(true)
    expect(enqueue(w(1), s)).toBe(true)
    expect(readQueue(s).map((i) => i.clientId)).toEqual(['id-1', 'id-2'])
  })

  it('ignora dati rovinati nella memoria', () => {
    expect(readQueue(memoryStore('non json'))).toEqual([])
    expect(readQueue(memoryStore('{"a":1}'))).toEqual([])
    expect(readQueue(memoryStore(JSON.stringify([w(1), { clientId: 5 }, null])))).toHaveLength(1)
  })

  it('senza memoria disponibile non si rompe', () => {
    expect(readQueue(null)).toEqual([])
    expect(enqueue(w(1), null)).toBe(true)
  })

  it('con la coda piena rifiuta il nuovo allenamento', () => {
    const s = memoryStore()
    for (let i = 0; i < MAX_PENDING; i++) enqueue(w(i), s)
    expect(enqueue(w(999), s)).toBe(false)
    expect(readQueue(s)).toHaveLength(MAX_PENDING)
  })
})

describe('invio della coda', () => {
  it('invia tutto in ordine e svuota la coda', async () => {
    const s = memoryStore()
    ;[1, 2, 3].forEach((n) => enqueue(w(n), s))
    const order: string[] = []
    const r = await flushQueue(async (i) => void order.push(i.clientId), retry, s)
    expect(order).toEqual(['id-1', 'id-2', 'id-3'])
    expect(r).toEqual({ sent: 3, kept: 0, dropped: 0 })
    expect(readQueue(s)).toEqual([])
  })

  it('senza rete si ferma al primo e tiene tutto il resto', async () => {
    const s = memoryStore()
    ;[1, 2, 3].forEach((n) => enqueue(w(n), s))
    const calls: string[] = []
    const r = await flushQueue(async (i) => {
      calls.push(i.clientId)
      throw new Error('rete')
    }, retry, s)
    expect(calls).toEqual(['id-1'])
    expect(r).toEqual({ sent: 0, kept: 3, dropped: 0 })
    expect(readQueue(s)).toHaveLength(3)
  })

  it('un rifiuto definitivo scarta solo quell’allenamento', async () => {
    const s = memoryStore()
    ;[1, 2, 3].forEach((n) => enqueue(w(n), s))
    const r = await flushQueue(async (i) => {
      if (i.clientId === 'id-2') throw new Error('invalid_values')
    }, retry, s)
    expect(r).toEqual({ sent: 2, kept: 0, dropped: 1 })
  })

  it('la rete cade a metà: i già inviati escono, gli altri restano', async () => {
    const s = memoryStore()
    ;[1, 2, 3].forEach((n) => enqueue(w(n), s))
    const r = await flushQueue(async (i) => {
      if (i.clientId === 'id-2') throw new Error('rete')
    }, retry, s)
    expect(r).toEqual({ sent: 1, kept: 2, dropped: 0 })
    expect(readQueue(s).map((i) => i.clientId)).toEqual(['id-2', 'id-3'])
  })

  it('quali errori si riprovano', () => {
    expect(isRetryableCode('network')).toBe(true)
    expect(isRetryableCode('rate_limited')).toBe(true)
    expect(isRetryableCode('invalid_values')).toBe(false)
    expect(isRetryableCode('too_many_reps')).toBe(false)
  })
})

describe('allenamenti a mano in coda', () => {
  it('il flag "a mano" si conserva e valori strani vengono scartati', () => {
    const s = memoryStore()
    enqueue({ ...w(1), manual: true }, s)
    enqueue(w(2), s)
    expect(readQueue(s).map((i) => i.manual)).toEqual([true, undefined])
    const broken = memoryStore(JSON.stringify([{ ...w(3), manual: 'sì' }]))
    expect(readQueue(broken)).toEqual([])
  })
})
