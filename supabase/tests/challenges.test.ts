import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { asAnon, asUser, befriend, createDb, mkUser, rpc, seed, type Db } from './harness.ts'

let db: Db
let ann: string
let bob: string
let cat: string
let dan: string // non amico di nessuno

beforeAll(async () => {
  db = await createDb()
  ann = await mkUser(db, 'ann_ch')
  bob = await mkUser(db, 'bob_ch')
  cat = await mkUser(db, 'cat_ch')
  dan = await mkUser(db, 'dan_ch')
  await befriend(db, ann, bob)
  await befriend(db, ann, cat)
}, 60_000)
afterAll(() => db.close())

const create = (uid: string, exercise: string | null, days: number, names: string[]) => rpc<any>(db, uid, 'create_challenge', exercise, days, names)
const list = (uid: string) => rpc<any[]>(db, uid, 'list_challenges')

describe('sfide tra amici', () => {
  let cid: string

  it('si crea invitando amici; gli invitati vedono l’invito, gli estranei no', async () => {
    const r = await create(ann, 'pushup', 7, ['bob_ch', 'CAT_CH'])
    cid = r.id
    expect(r.invited).toBe(2)
    const mine = await list(ann)
    expect(mine).toHaveLength(1)
    expect(mine[0]).toMatchObject({ exercise: 'pushup', metric: 'valid_reps', is_creator: true, my_status: 'accepted', finished: false })
    expect((await list(bob))[0]).toMatchObject({ my_status: 'invited', is_creator: false, creator: 'ann_ch' })
    expect(await list(dan)).toEqual([])
  })

  it('non si può invitare chi non è amico, né sé stessi, né nomi inesistenti', async () => {
    await expect(create(ann, 'pushup', 7, ['dan_ch'])).rejects.toThrow(/not_a_friend/)
    await expect(create(ann, 'pushup', 7, ['ann_ch'])).rejects.toThrow(/not_a_friend/)
    await expect(create(ann, 'pushup', 7, ['nessuno'])).rejects.toThrow(/not_a_friend/)
    // una creazione fallita non lascia sfide a metà
    expect(await list(ann)).toHaveLength(1)
  })

  it('valori non validi', async () => {
    await expect(create(ann, 'pushup', 0, ['bob_ch'])).rejects.toThrow(/invalid_values/)
    await expect(create(ann, 'pushup', 31, ['bob_ch'])).rejects.toThrow(/invalid_values/)
    await expect(create(ann, 'pushup', 7, [])).rejects.toThrow(/invalid_values/)
    await expect(create(ann, 'burpee', 7, ['bob_ch'])).rejects.toThrow(/unknown_exercise/)
  })

  it('la classifica conta solo gli allenamenti fatti da chi ha accettato, nel periodo e per l’esercizio', async () => {
    await seed(db, ann, { exercise: 'pushup', valid: 20, points: 20 })
    await seed(db, ann, { exercise: 'squat', valid: 50, points: 50 }) // altro esercizio: non conta
    await seed(db, ann, { exercise: 'pushup', valid: 99, points: 99, at: "now() - interval '3 days'" }) // prima dell'inizio
    await seed(db, bob, { exercise: 'pushup', valid: 30, points: 30 })
    // bob non ha ancora accettato: il suo punteggio non conta
    let c = (await list(ann))[0]
    expect(c.members.find((m: any) => m.username === 'bob_ch')).toMatchObject({ status: 'invited', score: 0 })
    expect(c.members.find((m: any) => m.username === 'ann_ch').score).toBe(20)

    await rpc(db, bob, 'respond_challenge', cid, true)
    c = (await list(ann))[0]
    expect(c.members.map((m: any) => [m.username, m.score])).toEqual([
      ['bob_ch', 30],
      ['ann_ch', 20],
      ['cat_ch', 0],
    ])
  })

  it('chi rifiuta sparisce dalla sfida (e dalla sua lista)', async () => {
    await rpc(db, cat, 'respond_challenge', cid, false)
    expect((await list(cat))).toEqual([])
    expect((await list(ann))[0].members.map((m: any) => m.username)).not.toContain('cat_ch')
  })

  it('non si può rispondere due volte né per conto di altri', async () => {
    await rpc(db, bob, 'respond_challenge', cid, false) // già accettata: non cambia
    expect((await list(bob))[0].my_status).toBe('accepted')
    await rpc(db, dan, 'respond_challenge', cid, true) // estraneo: non succede nulla
    expect(await list(dan)).toEqual([])
  })

  it('sfida a punti (tutti gli esercizi) e a secondi (plank)', async () => {
    const all = await create(bob, null, 3, ['ann_ch'])
    await rpc(db, ann, 'respond_challenge', all.id, true)
    const plank = await create(bob, 'plank', 3, ['ann_ch'])
    await rpc(db, ann, 'respond_challenge', plank.id, true)
    await seed(db, ann, { exercise: 'plank', seconds: 90, valid: 0, points: 18 })
    const lists = await list(ann)
    const byMetric = (m: string) => lists.find((c) => c.metric === m)
    expect(byMetric('points').label).toBe('Tutti gli esercizi')
    expect(byMetric('points').members.find((x: any) => x.username === 'ann_ch').score).toBeGreaterThanOrEqual(18)
    expect(byMetric('seconds').members.find((x: any) => x.username === 'ann_ch').score).toBe(90)
  })

  it('una sfida scaduta non accetta più risposte e dopo 7 giorni sparisce', async () => {
    const r = await create(ann, 'situp', 1, ['bob_ch'])
    await db.query(`update public.challenges set starts_at = now() - interval '2 days', ends_at = now() - interval '1 hour' where id = $1`, [r.id])
    await rpc(db, bob, 'respond_challenge', r.id, true)
    expect((await list(bob)).find((c) => c.id === r.id)).toBeUndefined() // invito mai accettato e scaduto: resta "invited"
    const inList = (await list(ann)).find((c) => c.id === r.id)
    expect(inList).toMatchObject({ finished: true })
    await db.query(`update public.challenges set ends_at = now() - interval '8 days', starts_at = now() - interval '9 days' where id = $1`, [r.id])
    expect((await list(ann)).find((c) => c.id === r.id)).toBeUndefined()
  })

  it('limite di sfide attive create contemporaneamente', async () => {
    const eve = await mkUser(db, 'eve_ch')
    await befriend(db, eve, bob)
    for (let i = 0; i < 5; i++) await create(eve, 'pushup', 7, ['bob_ch'])
    await expect(create(eve, 'pushup', 7, ['bob_ch'])).rejects.toThrow(/too_many_challenges/)
  })

  it('chi esce lascia la sfida; il creatore la annulla per tutti', async () => {
    const r = await create(cat, 'squat', 7, ['ann_ch'])
    await rpc(db, ann, 'leave_challenge', r.id)
    expect((await list(ann)).find((c) => c.id === r.id)).toBeUndefined()
    expect((await list(cat)).find((c) => c.id === r.id)).toBeDefined()
    await rpc(db, cat, 'leave_challenge', r.id)
    expect((await list(cat)).find((c) => c.id === r.id)).toBeUndefined()
    const { rows } = await db.query(`select count(*)::int as n from public.challenges where id = $1`, [r.id])
    expect(rows[0]).toEqual({ n: 0 })
  })
})

describe('sicurezza delle sfide', () => {
  it('le tabelle non sono leggibili né scrivibili dall’app', async () => {
    for (const t of ['challenges', 'challenge_members']) {
      await expect(asUser(db, ann, `select * from public.${t}`)).rejects.toThrow(/permission denied/i)
      await expect(asUser(db, ann, `delete from public.${t}`)).rejects.toThrow(/permission denied/i)
    }
    await expect(asUser(db, ann, `insert into public.challenge_members (challenge_id, user_id) select id, $1 from public.challenges limit 1`, [dan])).rejects.toThrow(/permission denied/i)
  })

  it('serve il login', async () => {
    await expect(asAnon(db, `select public.list_challenges()`)).rejects.toThrow(/permission denied/i)
  })

  it('un estraneo non può cancellare la sfida di altri', async () => {
    const before = (await list(ann)).length
    await rpc(db, dan, 'leave_challenge', (await list(ann))[0].id)
    expect(await list(ann)).toHaveLength(before)
  })
})
