import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { asUser, befriend, createDb, localTs, mkUser, MONTH_START, rpc, seed, submit, WEEK_START, type Db } from './harness.ts'

let db: Db
beforeAll(async () => {
  db = await createDb()
}, 60_000)
afterAll(async () => {
  await db.close()
})

// istanti sicuramente dentro la settimana/mese PRECEDENTE (e due settimane/un mese fa)
const LAST_WEEK = localTs(`${WEEK_START} - interval '3 days'`)
const TWO_WEEKS_AGO = localTs(`${WEEK_START} - interval '10 days'`)
const LAST_MONTH = localTs(`${MONTH_START} - interval '3 days'`)
const TWO_MONTHS_AGO = localTs(`${MONTH_START} - interval '40 days'`)

describe('amici', () => {
  it('richiesta → richiesta in arrivo → accettata: ora sono amici', async () => {
    const a = await mkUser(db, 'anna_a')
    const b = await mkUser(db, 'bruno_b')
    expect(await rpc(db, a, 'send_friend_request', 'Bruno_B')).toEqual({ result: 'sent' }) // maiuscole ignorate

    const forA = await rpc<any[]>(db, a, 'list_friends')
    expect(forA).toMatchObject([{ username: 'bruno_b', status: 'pending', direction: 'outgoing' }])
    const forB = await rpc<any[]>(db, b, 'list_friends')
    expect(forB).toMatchObject([{ username: 'anna_a', status: 'pending', direction: 'incoming' }])

    await rpc(db, b, 'respond_friend_request', forB[0].friendship_id, true)
    expect(await rpc<any[]>(db, a, 'list_friends')).toMatchObject([{ username: 'bruno_b', status: 'accepted', direction: 'friend' }])
    expect(await rpc<any[]>(db, b, 'list_friends')).toMatchObject([{ username: 'anna_a', direction: 'friend' }])
  })

  it('casi particolari: se stesso, sconosciuto, già inviata, già amici', async () => {
    const a = await mkUser(db, 'carla_c')
    const b = await mkUser(db, 'dario_d')
    expect(await rpc(db, a, 'send_friend_request', 'carla_c')).toEqual({ result: 'self' })
    expect(await rpc(db, a, 'send_friend_request', 'non_esiste_zz')).toEqual({ result: 'not_found' })
    await rpc(db, a, 'send_friend_request', 'dario_d')
    expect(await rpc(db, a, 'send_friend_request', 'dario_d')).toEqual({ result: 'already_sent' })
    const [req] = await rpc<any[]>(db, b, 'list_friends')
    await rpc(db, b, 'respond_friend_request', req.friendship_id, true)
    expect(await rpc(db, a, 'send_friend_request', 'dario_d')).toEqual({ result: 'already_friends' })
    expect(await rpc(db, b, 'send_friend_request', 'carla_c')).toEqual({ result: 'already_friends' })
  })

  it('se mi scrive chi ho già invitato, diventiamo amici subito', async () => {
    const a = await mkUser(db, 'elena_e')
    const b = await mkUser(db, 'fabio_f')
    await rpc(db, a, 'send_friend_request', 'fabio_f')
    expect(await rpc(db, b, 'send_friend_request', 'elena_e')).toEqual({ result: 'accepted' })
    expect(await rpc<any[]>(db, a, 'list_friends')).toMatchObject([{ status: 'accepted' }])
  })

  it('rifiutare cancella la richiesta; si può riprovare', async () => {
    const a = await mkUser(db)
    const b = await mkUser(db)
    const bName = (await db.query<{ username: string }>('select username from public.profiles where id = $1', [b])).rows[0].username
    await rpc(db, a, 'send_friend_request', bName)
    const [req] = await rpc<any[]>(db, b, 'list_friends')
    await rpc(db, b, 'respond_friend_request', req.friendship_id, false)
    expect(await rpc<any[]>(db, a, 'list_friends')).toEqual([])
    expect(await rpc(db, a, 'send_friend_request', bName)).toEqual({ result: 'sent' })
  })

  it('solo il destinatario può accettare: il mittente (o un terzo) no', async () => {
    const a = await mkUser(db)
    const b = await mkUser(db)
    const c = await mkUser(db)
    const bName = (await db.query<{ username: string }>('select username from public.profiles where id = $1', [b])).rows[0].username
    await rpc(db, a, 'send_friend_request', bName)
    const [req] = await rpc<any[]>(db, b, 'list_friends')
    await rpc(db, a, 'respond_friend_request', req.friendship_id, true) // il mittente prova ad auto-accettarsi
    await rpc(db, c, 'respond_friend_request', req.friendship_id, true) // un terzo
    expect((await rpc<any[]>(db, b, 'list_friends'))[0].status).toBe('pending')
  })

  it('si può togliere un amico o annullare una richiesta; un estraneo non può', async () => {
    const a = await mkUser(db)
    const b = await mkUser(db)
    const c = await mkUser(db)
    await befriend(db, a, b)
    const [f] = await rpc<any[]>(db, a, 'list_friends')
    await rpc(db, c, 'remove_friend', f.friendship_id)
    expect(await rpc<any[]>(db, a, 'list_friends')).toHaveLength(1)
    await rpc(db, b, 'remove_friend', f.friendship_id)
    expect(await rpc<any[]>(db, a, 'list_friends')).toHaveLength(0)
  })
})

describe('classifica', () => {
  const board = (u: string, period: string) => rpc<any[]>(db, u, 'leaderboard', period)

  it('mostra me e gli amici accettati: non le richieste in sospeso né gli sconosciuti', async () => {
    const me = await mkUser(db, 'io_lb1')
    const friend = await mkUser(db, 'amico_lb1')
    const pending = await mkUser(db, 'sospeso_lb1')
    const stranger = await mkUser(db, 'estraneo_lb1')
    await befriend(db, me, friend)
    await db.query(`insert into public.friendships (requester_id, addressee_id) values ($1, $2)`, [pending, me])
    for (const u of [me, friend, pending, stranger]) await seed(db, u, { points: 10 })
    expect((await board(me, 'all')).map((r) => r.username).sort()).toEqual(['amico_lb1', 'io_lb1'])
  })

  it('ordina per punti e segna chi sono io', async () => {
    const me = await mkUser(db, 'io_lb2')
    const a = await mkUser(db, 'alfa_lb2')
    const b = await mkUser(db, 'beta_lb2')
    await befriend(db, me, a)
    await befriend(db, me, b)
    await seed(db, me, { points: 20 })
    await seed(db, a, { points: 50 })
    await seed(db, b, { points: 5 })
    const rows = await board(me, 'week')
    expect(rows.map((r) => [r.rank, r.username, r.points])).toEqual([
      [1, 'alfa_lb2', 50],
      [2, 'io_lb2', 20],
      [3, 'beta_lb2', 5],
    ])
    expect(rows.map((r) => r.is_me)).toEqual([false, true, false])
  })

  it('a pari punti si guardano le ripetizioni valide; se uguali, stesso posto', async () => {
    const me = await mkUser(db, 'io_lb3')
    const a = await mkUser(db, 'alfa_lb3')
    const b = await mkUser(db, 'beta_lb3')
    await befriend(db, me, a)
    await befriend(db, me, b)
    await seed(db, me, { exercise: 'plank', points: 10, valid: 0, seconds: 50 })
    await seed(db, a, { points: 10, valid: 10 })
    await seed(db, b, { points: 10, valid: 10 })
    const rows = await board(me, 'all')
    expect(rows.map((r) => [r.rank, r.username])).toEqual([
      [1, 'alfa_lb3'],
      [1, 'beta_lb3'],
      [3, 'io_lb3'],
    ])
  })

  it('gli amici senza allenamenti compaiono a 0 punti', async () => {
    const me = await mkUser(db, 'io_lb4')
    const lazy = await mkUser(db, 'pigro_lb4')
    await befriend(db, me, lazy)
    await seed(db, me, { points: 7 })
    expect((await board(me, 'week')).map((r) => [r.username, r.points])).toEqual([['io_lb4', 7], ['pigro_lb4', 0]])
  })

  it('settimanale, mensile e storica separano i periodi', async () => {
    const me = await mkUser(db, 'io_lb5')
    await seed(db, me, { points: 10 }) // adesso
    await seed(db, me, { points: 100, at: LAST_WEEK }) // settimana scorsa
    await seed(db, me, { points: 1000, at: LAST_MONTH }) // mese scorso
    await seed(db, me, { points: 10000, at: TWO_MONTHS_AGO })
    const pts = async (p: string) => (await board(me, p))[0].points
    expect(await pts('week')).toBe(10)
    expect(await pts('all')).toBe(11110)
    // il mese in corso non contiene né il mese scorso né quello prima
    const month = await pts('month')
    expect(month === 10 || month === 110).toBe(true) // 110 solo se la settimana scorsa cade ancora nel mese in corso
  })

  it('periodo non valido', async () => {
    const me = await mkUser(db)
    await expect(board(me, 'anno')).rejects.toThrow(/invalid_period/)
  })

  it('il punteggio si aggiorna subito dopo un salvataggio', async () => {
    const me = await mkUser(db, 'io_lb6')
    const f = await mkUser(db, 'amico_lb6')
    await befriend(db, me, f)
    await submit(db, f, 'squat', 8, 0, 30)
    expect((await board(me, 'week'))[0]).toMatchObject({ username: 'amico_lb6', points: 8, valid_reps: 8 })
    await submit(db, me, 'pushup', 12, 0, 30)
    expect((await board(me, 'week'))[0]).toMatchObject({ username: 'io_lb6', points: 12 })
  })
})

describe('recap', () => {
  async function scenario() {
    const me = await mkUser(db, `io_rc_${Math.random().toString(36).slice(2, 7)}`)
    const f1 = await mkUser(db, `ale_rc_${Math.random().toString(36).slice(2, 7)}`)
    const f2 = await mkUser(db, `bea_rc_${Math.random().toString(36).slice(2, 7)}`)
    const stranger = await mkUser(db)
    await befriend(db, me, f1)
    await befriend(db, me, f2)
    // settimana scorsa
    await seed(db, me, { exercise: 'pushup', points: 30, at: LAST_WEEK })
    await seed(db, me, { exercise: 'plank', points: 20, valid: 0, seconds: 100, at: LAST_WEEK })
    await seed(db, f1, { exercise: 'squat', points: 80, at: LAST_WEEK })
    await seed(db, f2, { exercise: 'situp', points: 10, at: LAST_WEEK })
    await seed(db, stranger, { exercise: 'pushup', points: 5000, at: LAST_WEEK })
    // due settimane fa (solo io)
    await seed(db, me, { exercise: 'pushup', points: 25, at: TWO_WEEKS_AGO })
    return { me, f1, f2, stranger }
  }

  it('settimana scorsa: vincitore, podio, miei progressi e miglior esercizio', async () => {
    const { me, f1, f2 } = await scenario()
    const r = await rpc<any>(db, me, 'recap', 'week', 1)
    expect(r).toMatchObject({ period: 'week', offset: 1, is_complete: true, participants: 3, is_winner: false })
    expect(r.winner).toMatchObject({ user_id: f1, points: 80 })
    expect(r.winner_best_exercise).toMatchObject({ exercise: 'squat', points: 80 })
    expect(r.podium.map((p: any) => p.user_id)).toEqual([f1, me, f2])
    expect(r.me).toMatchObject({ rank: 2, points: 50, valid_reps: 30, plank_seconds: 100, workouts: 2, active_days: 1 })
    expect(r.previous).toMatchObject({ points: 25, valid_reps: 25, workouts: 1 })
    expect(r.delta_points).toBe(25)
    expect(r.delta_pct).toBe(100)
    expect(r.best_exercise).toMatchObject({ exercise: 'pushup', points: 30, valid_reps: 30 })
    expect(r.by_exercise.map((e: any) => [e.exercise, e.points])).toEqual([['pushup', 30], ['plank', 20]])
  })

  it('gli sconosciuti non possono vincere il recap', async () => {
    const { me, stranger } = await scenario()
    const r = await rpc<any>(db, me, 'recap', 'week', 1)
    expect(r.winner.user_id).not.toBe(stranger)
    expect(JSON.stringify(r)).not.toContain(stranger)
  })

  it('chi vince vede is_winner = true', async () => {
    const { f1 } = await scenario()
    const r = await rpc<any>(db, f1, 'recap', 'week', 1)
    expect(r.is_winner).toBe(true)
    expect(r.me.rank).toBe(1)
  })

  it('mese scorso e confronto con il mese prima', async () => {
    const me = await mkUser(db)
    const f = await mkUser(db)
    await befriend(db, me, f)
    await seed(db, me, { points: 40, at: LAST_MONTH })
    await seed(db, me, { points: 100, at: TWO_MONTHS_AGO })
    await seed(db, f, { exercise: 'squat', points: 60, at: LAST_MONTH })
    const r = await rpc<any>(db, me, 'recap', 'month', 1)
    expect(r).toMatchObject({ period: 'month', is_complete: true })
    expect(r.winner.user_id).toBe(f)
    expect(r.me).toMatchObject({ points: 40, rank: 2 })
    expect(r.previous.points).toBe(100)
    expect(r.delta_points).toBe(-60)
    expect(r.delta_pct).toBe(-60)
  })

  it('periodo in corso (offset 0): non è ancora concluso', async () => {
    const me = await mkUser(db)
    await submit(db, me, 'pushup', 9, 1, 40)
    const r = await rpc<any>(db, me, 'recap', 'week', 0)
    expect(r.is_complete).toBe(false)
    expect(r.is_winner).toBe(true)
    expect(r.me).toMatchObject({ points: 9, rank: 1 })
    expect(r.best_exercise).toMatchObject({ exercise: 'pushup' })
  })

  it('senza dati: nessun vincitore e nessun miglior esercizio', async () => {
    const me = await mkUser(db)
    const r = await rpc<any>(db, me, 'recap', 'week', 1)
    expect(r).toMatchObject({ winner: null, participants: 0, is_winner: false, best_exercise: null, delta_pct: null })
    expect(r.me.points).toBe(0)
    expect(r.podium).toEqual([])
  })

  it('periodi non validi', async () => {
    const me = await mkUser(db)
    await expect(rpc(db, me, 'recap', 'anno', 1)).rejects.toThrow(/invalid_period/)
    await expect(rpc(db, me, 'recap', 'week', -1)).rejects.toThrow(/invalid_period/)
    await expect(asUser(db, me, `select public.recap('all', 1)`)).rejects.toThrow(/invalid_period/)
  })
})
