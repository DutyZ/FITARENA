import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { befriend, createDb, mkUser, rpc, type Db } from './harness.ts'

let db: Db
let ann: string

beforeAll(async () => {
  db = await createDb()
  ann = await mkUser(db, 'ann_man')
}, 60_000)
afterAll(() => db.close())

const manual = (uid: string, exercise: string, valid: number, seconds = 60, clientId: string | null = null) =>
  rpc<any>(db, uid, 'submit_workout', exercise, valid, 0, seconds, clientId, true)
const camera = (uid: string, exercise: string, valid: number, rejected = 0, seconds = 60) =>
  rpc<any>(db, uid, 'submit_workout', exercise, valid, rejected, seconds, null, false)

describe('allenamenti senza telecamera', () => {
  it('valgono la metà dei punti (arrotondata per difetto) e sono segnati come "a mano"', async () => {
    const r = await manual(ann, 'pushup', 21)
    expect(r).toMatchObject({ points: 10, manual: true, capped: false })
    const { rows } = await db.query(`select source, valid_reps, rejected_reps, points from public.workouts where id = $1`, [r.workout_id])
    expect(rows[0]).toEqual({ source: 'manual', valid_reps: 21, rejected_reps: 0, points: 10 })
  })

  it('il plank a mano vale la metà dei punti (1 punto ogni 5 s → 0,5)', async () => {
    const u = await mkUser(db, 'plk_man')
    expect((await manual(u, 'plank', 0, 100)).points).toBe(10) // 20 punti pieni → 10
  })

  it('con la telecamera i punti restano quelli di sempre', async () => {
    const u = await mkUser(db, 'cam_man')
    expect(await camera(u, 'pushup', 21)).toMatchObject({ points: 21, manual: false })
  })

  it('niente ripetizioni "scartate" a mano; valori vuoti o assurdi rifiutati come sempre', async () => {
    const u = await mkUser(db, 'inv_man')
    await expect(rpc(db, u, 'submit_workout', 'pushup', 10, 2, 60, null, true)).rejects.toThrow(/invalid_values/)
    await expect(manual(u, 'pushup', 0)).rejects.toThrow(/empty_workout/)
    await expect(manual(u, 'pushup', 9999)).rejects.toThrow(/too_many_reps/)
    await expect(manual(u, 'plank', 0, 0)).rejects.toThrow(/empty_workout/)
    await expect(manual(u, 'plank', 0, 99999)).rejects.toThrow(/too_long/)
    await expect(manual(u, 'boh', 5)).rejects.toThrow(/unknown_exercise/)
  })
})

describe('tetto giornaliero dei punti a mano', () => {
  it('oltre il tetto (60) i punti si fermano; poi nuovi allenamenti a mano sono rifiutati', async () => {
    const u = await mkUser(db, 'cap_man')
    expect(await manual(u, 'pushup', 100)).toMatchObject({ points: 50, capped: false })
    // altri 100 rip. varrebbero 50, ma ne restano 10 sul tetto
    expect(await manual(u, 'pushup', 100)).toMatchObject({ points: 10, capped: true })
    await expect(manual(u, 'pushup', 10)).rejects.toThrow(/manual_cap_reached/)
    // con la telecamera si può continuare senza limiti
    expect((await camera(u, 'pushup', 30)).points).toBe(30)
    const stats = await rpc<any>(db, u, 'my_stats')
    expect(stats.totals.points).toBe(90)
    expect(stats.totals.manual_reps).toBe(200)
  })

  it('il tetto è giornaliero: i punti a mano di ieri non contano oggi', async () => {
    const u = await mkUser(db, 'day_man')
    await db.query(`insert into public.workouts (user_id, exercise, valid_reps, points, day, source) values ($1, 'pushup', 120, 60, public.today_local() - 1, 'manual')`, [u])
    expect((await manual(u, 'pushup', 20)).points).toBe(10)
  })

  it('un salvataggio ripetuto (rete lenta) non conta due volte né due volte nel tetto', async () => {
    const u = await mkUser(db, 'dup_man')
    const id = '44444444-4444-4444-8444-444444444444'
    const first = await manual(u, 'pushup', 40, 60, id)
    const again = await manual(u, 'pushup', 40, 60, id)
    expect(again).toMatchObject({ duplicate: true, points: first.points })
    const { rows } = await db.query(`select count(*)::int as n from public.workouts where user_id = $1`, [u])
    expect(rows[0]).toEqual({ n: 1 })
  })
})

describe('a mano non conta come "verificato"', () => {
  it('badge sulle ripetizioni (100 rip. valide) non si prendono a mano, quello sugli allenamenti sì', async () => {
    const u = await mkUser(db, 'bdg_man')
    await manual(u, 'pushup', 400) // 400 rip. a mano in un colpo (i punti si fermano al tetto)
    const stats = await rpc<any>(db, u, 'my_stats')
    const earned = stats.badges.filter((b: any) => b.earned_at).map((b: any) => b.code)
    expect(earned).toContain('first_workout')
    expect(earned).not.toContain('reps_100')
    expect(earned).not.toContain('reps_1000')
    expect(earned).not.toContain('clean_25')
  })

  it('con la telecamera gli stessi badge si prendono', async () => {
    const u = await mkUser(db, 'bdg2_man')
    await camera(u, 'pushup', 120)
    const earned = (await rpc<any>(db, u, 'my_stats')).badges.filter((b: any) => b.earned_at).map((b: any) => b.code)
    expect(earned).toContain('reps_100')
  })

  it('la classifica conta i punti (anche a mano) ma le "ripetizioni valide" solo quelle con la telecamera', async () => {
    const x = await mkUser(db, 'x_man')
    const y = await mkUser(db, 'y_man')
    await befriend(db, x, y)
    await manual(x, 'pushup', 100) // 50 punti, 0 rip. verificate
    await camera(y, 'pushup', 30) // 30 punti, 30 rip. verificate
    const board = await rpc<any[]>(db, x, 'leaderboard', 'week')
    expect(board.map((r) => [r.username, r.points, r.valid_reps])).toEqual([
      ['x_man', 50, 0],
      ['y_man', 30, 30],
    ])
  })

  it('nelle sfide a ripetizioni contano solo gli allenamenti con la telecamera; in quelle a punti tutti', async () => {
    const p = await mkUser(db, 'p_man')
    const q = await mkUser(db, 'q_man')
    await befriend(db, p, q)
    const reps = await rpc<any>(db, p, 'create_challenge', 'pushup', 3, ['q_man'])
    const pts = await rpc<any>(db, p, 'create_challenge', null, 3, ['q_man'])
    await rpc(db, q, 'respond_challenge', reps.id, true)
    await rpc(db, q, 'respond_challenge', pts.id, true)
    await manual(p, 'pushup', 100) // a mano: 50 punti
    await camera(q, 'pushup', 20)
    const list = await rpc<any[]>(db, p, 'list_challenges')
    const score = (id: string, name: string) => list.find((c) => c.id === id).members.find((m: any) => m.username === name).score
    expect(score(reps.id, 'p_man')).toBe(0) // a mano: non conta nella sfida a ripetizioni
    expect(score(reps.id, 'q_man')).toBe(20)
    expect(score(pts.id, 'p_man')).toBe(50) // nella sfida a punti sì (già ridotti)
    expect(score(pts.id, 'q_man')).toBe(20)
  })

  it('una sola versione della funzione di salvataggio', async () => {
    expect((await db.query(`select count(*)::int as n from pg_proc where proname = 'submit_workout'`)).rows[0]).toEqual({ n: 1 })
  })
})
