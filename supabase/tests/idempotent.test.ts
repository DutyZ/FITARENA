import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createDb, mkUser, rpc, type Db } from './harness.ts'

let db: Db
let ann: string
const ID = '11111111-1111-4111-8111-111111111111'

beforeAll(async () => {
  db = await createDb()
  ann = await mkUser(db, 'ann_idem')
}, 60_000)
afterAll(() => db.close())

const send = (uid: string, clientId: string | null, valid = 10) => rpc<any>(db, uid, 'submit_workout', 'pushup', valid, 0, 30, clientId)

describe('salvataggio senza doppioni (allenamenti inviati offline)', () => {
  it('lo stesso codice inviato due volte conta una volta sola', async () => {
    const first = await send(ann, ID)
    const again = await send(ann, ID)
    expect(first.points).toBe(10)
    expect(again).toMatchObject({ duplicate: true, points: 10, workout_id: first.workout_id, total_points: 10, leveled_up: false, new_badges: [] })
    const { rows } = await db.query(`select count(*)::int as n, sum(points)::int as pts from public.workouts where user_id = $1`, [ann])
    expect(rows[0]).toEqual({ n: 1, pts: 10 })
  })

  it('codici diversi (o nessun codice) sono allenamenti diversi', async () => {
    await send(ann, '22222222-2222-4222-8222-222222222222')
    await send(ann, null)
    await send(ann, null)
    const { rows } = await db.query(`select count(*)::int as n from public.workouts where user_id = $1`, [ann])
    expect(rows[0]).toEqual({ n: 4 })
  })

  it('lo stesso codice di un altro utente è un altro salvataggio', async () => {
    const bob = await mkUser(db, 'bob_idem')
    const r = await send(bob, ID, 7)
    expect(r.duplicate).toBeUndefined()
    expect(r.points).toBe(7)
  })

  it('un doppione non aggira i limiti e non cambia i punti già dati', async () => {
    const before = await rpc<any>(db, ann, 'my_stats')
    await send(ann, ID, 500)
    const after = await rpc<any>(db, ann, 'my_stats')
    expect(after.totals.points).toBe(before.totals.points)
  })

  it('esiste una sola versione della funzione (niente doppioni di funzione)', async () => {
    const { rows } = await db.query(`select count(*)::int as n from pg_proc where proname = 'submit_workout'`)
    expect(rows[0]).toEqual({ n: 1 })
  })
})
