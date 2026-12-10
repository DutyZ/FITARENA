import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { asAnon, asUser, befriend, createDb, mkUser, rpc, seed, submit, type Db } from './harness.ts'

let db: Db
beforeAll(async () => {
  db = await createDb()
}, 60_000)
afterAll(async () => {
  await db.close()
})

const denied = /permission denied|violates row-level security|not_authenticated/i

describe('registrazione e profili', () => {
  it('il profilo viene creato da solo con il nome utente scelto', async () => {
    const id = await mkUser(db, 'Mario_88')
    const rows = await asUser<{ username: string; display_name: string }>(db, id, 'select username, display_name from public.profiles')
    expect(rows).toEqual([{ username: 'Mario_88', display_name: 'Mario_88' }])
  })

  it('senza nome utente nei metadati ne assegna uno automatico', async () => {
    const { rows } = await db.query<{ id: string }>(`insert into auth.users (email) values ('x@example.com') returning id`)
    const p = await db.query<{ username: string }>('select username from public.profiles where id = $1', [rows[0].id])
    expect(p.rows[0].username).toMatch(/^user_[0-9a-f]{8}$/)
  })

  it('rifiuta nomi utente non validi (spazi, troppo corti) e doppioni senza distinzione di maiuscole', async () => {
    await expect(mkUser(db, 'a b c')).rejects.toThrow()
    await expect(mkUser(db, 'ab')).rejects.toThrow()
    await mkUser(db, 'Luca_01')
    await expect(mkUser(db, 'luca_01')).rejects.toThrow()
  })

  it('username_available funziona anche senza login e ignora le maiuscole', async () => {
    await mkUser(db, 'Giulia')
    expect((await asAnon<{ username_available: boolean }>(db, `select public.username_available('giulia')`))[0].username_available).toBe(false)
    expect((await asAnon<{ username_available: boolean }>(db, `select public.username_available('libero_123')`))[0].username_available).toBe(true)
  })

  it('un utente può cambiare il proprio nome visualizzato, ma non lo username né il profilo altrui', async () => {
    const a = await mkUser(db)
    const b = await mkUser(db)
    await befriend(db, a, b)
    await asUser(db, a, `update public.profiles set display_name = 'Il Capo' where id = $1`, [a])
    expect((await asUser<{ display_name: string }>(db, a, 'select display_name from public.profiles where id = $1', [a]))[0].display_name).toBe('Il Capo')
    await expect(asUser(db, a, `update public.profiles set username = 'hacker' where id = $1`, [a])).rejects.toThrow(denied)
    // sul profilo di un amico l'update non tocca nessuna riga (RLS)
    await asUser(db, a, `update public.profiles set display_name = 'Hackerato' where id = $1`, [b])
    const { rows } = await db.query<{ display_name: string }>('select display_name from public.profiles where id = $1', [b])
    expect(rows[0].display_name).not.toBe('Hackerato')
  })

  it('si vedono solo il proprio profilo e quelli degli amici, non quelli degli sconosciuti', async () => {
    const a = await mkUser(db)
    const friend = await mkUser(db)
    const stranger = await mkUser(db)
    await befriend(db, a, friend)
    const ids = (await asUser<{ id: string }>(db, a, 'select id from public.profiles')).map((r) => r.id)
    expect(ids).toContain(a)
    expect(ids).toContain(friend)
    expect(ids).not.toContain(stranger)
  })
})

describe('il punteggio non è modificabile dal client', () => {
  it('non si può inserire un allenamento a mano (nemmeno con punti falsi)', async () => {
    const u = await mkUser(db)
    await expect(
      asUser(db, u, `insert into public.workouts (user_id, exercise, valid_reps, points, day) values ($1, 'pushup', 1, 999999, current_date)`, [u]),
    ).rejects.toThrow(denied)
  })

  it('non si possono modificare o cancellare i propri allenamenti', async () => {
    const u = await mkUser(db)
    await submit(db, u, 'pushup', 5, 0, 30)
    await expect(asUser(db, u, `update public.workouts set points = 1000000 where user_id = $1`, [u])).rejects.toThrow(denied)
    await expect(asUser(db, u, `delete from public.workouts where user_id = $1`, [u])).rejects.toThrow(denied)
    const { rows } = await db.query<{ points: number }>('select points from public.workouts where user_id = $1', [u])
    expect(rows).toEqual([{ points: 5 }])
  })

  it('non si possono assegnare badge, amicizie o profili a mano', async () => {
    const a = await mkUser(db)
    const b = await mkUser(db)
    await expect(asUser(db, a, `insert into public.user_badges (user_id, badge_code) values ($1, 'points_1000')`, [a])).rejects.toThrow(denied)
    await expect(asUser(db, a, `insert into public.friendships (requester_id, addressee_id, status) values ($1, $2, 'accepted')`, [a, b])).rejects.toThrow(denied)
    await expect(asUser(db, a, `insert into public.profiles (id, username, display_name) values (gen_random_uuid(), 'fake', 'fake')`)).rejects.toThrow(denied)
  })

  it('non si possono cambiare le regole del gioco (punti, livelli, badge, impostazioni)', async () => {
    const u = await mkUser(db)
    await expect(asUser(db, u, `update public.exercise_rules set points_per_valid_rep = 1000`)).rejects.toThrow(denied)
    await expect(asUser(db, u, `update public.levels set min_points = 0`)).rejects.toThrow(denied)
    await expect(asUser(db, u, `delete from public.badges`)).rejects.toThrow(denied)
    await expect(asUser(db, u, `update public.game_settings set value = '1000000'`)).rejects.toThrow(denied)
  })

  it('le regole si possono però leggere (serve all’anteprima dei punti)', async () => {
    const u = await mkUser(db)
    const rows = await asUser(db, u, 'select exercise from public.exercise_rules')
    expect(rows).toHaveLength(6)
  })

  it('le funzioni interne non sono chiamabili dall’app', async () => {
    const u = await mkUser(db)
    await expect(asUser(db, u, `select public.award_badges($1)`, [u])).rejects.toThrow(denied)
    await expect(asUser(db, u, `select * from public.calc_streak($1)`, [u])).rejects.toThrow(denied)
    await expect(asUser(db, u, `select public.circle_of($1)`, [u])).rejects.toThrow(denied)
    await expect(asUser(db, u, `select * from public.period_standings($1, '-infinity', 'infinity')`, [u])).rejects.toThrow(denied)
  })
})

describe('senza login non si può fare nulla', () => {
  it('anon non legge tabelle né chiama le funzioni', async () => {
    await expect(asAnon(db, 'select * from public.workouts')).rejects.toThrow(denied)
    await expect(asAnon(db, 'select * from public.profiles')).rejects.toThrow(denied)
    await expect(asAnon(db, `select public.submit_workout('pushup', 1, 0, 0)`)).rejects.toThrow(denied)
    await expect(asAnon(db, 'select public.my_stats()')).rejects.toThrow(denied)
    await expect(asAnon(db, `select * from public.leaderboard('all')`)).rejects.toThrow(denied)
  })
})

describe('privacy dei dati degli allenamenti', () => {
  it('ognuno vede solo i propri allenamenti, anche tra amici', async () => {
    const a = await mkUser(db)
    const b = await mkUser(db)
    await befriend(db, a, b)
    await submit(db, a, 'squat', 4, 0, 10)
    await submit(db, b, 'squat', 9, 0, 10)
    const mine = await asUser<{ user_id: string }>(db, a, 'select user_id from public.workouts')
    expect(mine.every((r) => r.user_id === a)).toBe(true)
    expect(mine).toHaveLength(1)
    const badges = await asUser<{ user_id: string }>(db, a, 'select user_id from public.user_badges')
    expect(badges.every((r) => r.user_id === a)).toBe(true)
  })

  it('le richieste di amicizia le vedono solo le due persone coinvolte', async () => {
    const a = await mkUser(db)
    const b = await mkUser(db)
    const c = await mkUser(db)
    await db.query(`insert into public.friendships (requester_id, addressee_id) values ($1, $2)`, [a, b])
    expect(await asUser(db, a, 'select id from public.friendships')).toHaveLength(1)
    expect(await asUser(db, b, 'select id from public.friendships')).toHaveLength(1)
    expect(await asUser(db, c, 'select id from public.friendships')).toHaveLength(0)
  })

  it('classifica e recap non rivelano nulla di chi non è amico', async () => {
    const a = await mkUser(db)
    const stranger = await mkUser(db, 'sconosciuto_x')
    await seed(db, stranger, { points: 500 })
    const board = await rpc<{ username: string }[]>(db, a, 'leaderboard', 'all')
    expect(board.map((r) => r.username)).not.toContain('sconosciuto_x')
    const recap = await rpc<any>(db, a, 'recap', 'week', 0)
    expect(recap.winner).toBeNull()
  })
})
