import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { asAnon, asUser, befriend, createDb, mkUser, rpc, type Db } from './harness.ts'

let db: Db
let ann: string
let bob: string
let cat: string

const saveBody = (uid: string, over: { weight?: number; target?: number; kcal?: number | null } = {}) =>
  rpc<any>(db, uid, 'save_body_profile', 'male', 30, 180, over.weight ?? 90, over.target ?? 80, 'light', 'beginner', 3, 'normal', 0, 600, 4, over.kcal === undefined ? 2000 : over.kcal)

const meals = (uid: string, daysAgo: number, kcals: number[]) =>
  Promise.all(kcals.map((k, i) => db.query(`insert into public.meals (user_id, day, name, kcal, source) values ($1, public.today_local() - $2::int, $3, $4, 'manual')`, [uid, daysAgo, `pasto ${i}`, k])))

const weighDay = (uid: string, daysAgo: number, kg: number) =>
  db.query(`insert into public.weight_log (user_id, day, weight_kg) values ($1, public.today_local() - $2::int, $3) on conflict do nothing`, [uid, daysAgo, kg])

const points = async (uid: string, kind?: string) =>
  (await db.query<{ n: number }>(`select coalesce(sum(points), 0)::int as n from public.wellness_points where user_id = $1 ${kind ? `and kind = '${kind}'` : ''}`, [uid])).rows[0].n

beforeAll(async () => {
  db = await createDb()
  ann = await mkUser(db, 'ann_we')
  bob = await mkUser(db, 'bob_we')
  cat = await mkUser(db, 'cat_we')
  await befriend(db, ann, bob)
}, 60_000)
afterAll(() => db.close())

describe('pesata quotidiana', () => {
  it('log_weight restituisce i punti e li assegna una volta sola al giorno', async () => {
    await saveBody(ann)
    await db.query(`delete from public.wellness_points where user_id = $1`, [ann]) // il salvataggio del profilo non dà punti, ma partiamo puliti
    await db.query(`delete from public.weight_log where user_id = $1`, [ann])
    const first = await rpc<any>(db, ann, 'log_weight', 89.4)
    expect(first).toMatchObject({ weighin_points: 3, streak_bonus: 0, streak: 1 })
    const again = await rpc<any>(db, ann, 'log_weight', 89.2) // correggere il peso lo aggiorna, ma niente punti doppi
    expect(again.weighin_points).toBe(0)
    expect(await points(ann, 'weighin')).toBe(3)
    expect(await rpc(db, ann, 'get_body_profile')).toMatchObject({ weight_kg: 89.2 })
  })

  it('rifiuta pesi impossibili', async () => {
    await expect(rpc(db, ann, 'log_weight', 12)).rejects.toThrow(/invalid_values/)
  })

  it('7 giorni di fila = bonus; un giorno saltato spezza la serie', async () => {
    const dan = await mkUser(db, 'dan_we')
    for (let d = 1; d <= 6; d++) await weighDay(dan, d, 80)
    const r = await rpc<any>(db, dan, 'log_weight', 79.5)
    expect(r).toMatchObject({ weighin_points: 3, streak_bonus: 10, streak: 7 })
    expect(await points(dan)).toBe(13)
    // il bonus non si ripete lo stesso giorno
    expect((await rpc<any>(db, dan, 'log_weight', 79.4)).streak_bonus).toBe(0)

    const eve = await mkUser(db, 'eve_we')
    for (const d of [1, 2, 4, 5, 6]) await weighDay(eve, d, 70) // manca il giorno 3
    expect((await rpc<any>(db, eve, 'log_weight', 70)).streak).toBe(3)
  })

  it('la serie resta viva se oggi non ti sei ancora pesato (conta fino a ieri)', async () => {
    const fay = await mkUser(db, 'fay_we')
    for (const d of [1, 2, 3]) await weighDay(fay, d, 75)
    expect((await rpc<any>(db, fay, 'my_wellness')).weighin_streak).toBe(3)
    expect((await rpc<any>(db, fay, 'my_wellness')).weighed_today).toBe(false)
    const old = await mkUser(db, 'old_we')
    await weighDay(old, 2, 75)
    expect((await rpc<any>(db, old, 'my_wellness')).weighin_streak).toBe(0)
  })
})

describe('calorie giuste (claim_wellness)', () => {
  it('entro ±10% dell’obiettivo: 6 punti; entro ±20%: 3; oltre: niente', async () => {
    const gus = await mkUser(db, 'gus_we')
    await saveBody(gus, { kcal: 2000 })
    await meals(gus, 1, [600, 800, 700]) // 2100: +5% → 6
    await meals(gus, 2, [700, 800, 700]) // 2200: +10% → 6 (il limite è incluso)
    await meals(gus, 3, [800, 800, 800]) // 2400: +20% → 3
    const r = await rpc<any>(db, gus, 'claim_wellness')
    expect(r.total).toBe(15)
    expect(r.awarded.map((a: any) => a.points).sort()).toEqual([3, 6, 6])
  })

  it('serve un obiettivo e almeno 3 pasti; fuori misura non dà punti', async () => {
    const hal = await mkUser(db, 'hal_we')
    await saveBody(hal, { kcal: 2000 })
    await meals(hal, 1, [2000]) // un solo pasto: non vale
    await meals(hal, 2, [300, 300, 300]) // troppo poco
    await meals(hal, 3, [1500, 1500, 1500]) // troppo
    expect((await rpc<any>(db, hal, 'claim_wellness')).total).toBe(0)
    const noTarget = await mkUser(db, 'ivo_we')
    await saveBody(noTarget, { kcal: null })
    await meals(noTarget, 1, [700, 700, 600])
    expect((await rpc<any>(db, noTarget, 'claim_wellness')).total).toBe(0)
  })

  it('si può chiamare più volte: ogni giorno vale una volta sola', async () => {
    const jan = await mkUser(db, 'jan_we')
    await saveBody(jan, { kcal: 2000 })
    await meals(jan, 1, [700, 700, 600])
    expect((await rpc<any>(db, jan, 'claim_wellness')).total).toBe(6)
    expect((await rpc<any>(db, jan, 'claim_wellness')).total).toBe(0)
    expect(await points(jan, 'diet')).toBe(6)
  })

  it('conta solo i giorni degli ultimi 3 (e non oggi)', async () => {
    const kim = await mkUser(db, 'kim_we')
    await saveBody(kim, { kcal: 2000 })
    await meals(kim, 0, [700, 700, 600]) // oggi: non ancora finito
    await meals(kim, 5, [700, 700, 600]) // troppo vecchio
    expect((await rpc<any>(db, kim, 'claim_wellness')).total).toBe(0)
  })

  it('senza profilo non succede nulla', async () => {
    expect(await rpc(db, cat, 'claim_wellness')).toMatchObject({ total: 0, awarded: [] })
  })
})

describe('settimana nella direzione giusta', () => {
  // lunedì della settimana scorsa e di quella prima, come giorni fa rispetto a oggi
  const daysAgoOfMonday = async () => (await db.query<{ d: number }>(`select (public.today_local() - date_trunc('week', public.today_local()::timestamp)::date)::int as d`)).rows[0].d

  async function weeks(uid: string, before: number[], now: number[]) {
    const dow = await daysAgoOfMonday() // giorni da lunedì scorso... = quanti giorni fa è stato il lunedì di questa settimana
    const lastMonday = dow + 7
    const prevMonday = dow + 14
    for (let i = 0; i < before.length; i++) await weighDay(uid, prevMonday - i, before[i])
    for (let i = 0; i < now.length; i++) await weighDay(uid, lastMonday - i, now[i])
  }

  it('dimagrire: media in calo di 0,1-1,2 kg = 10 punti', async () => {
    const lia = await mkUser(db, 'lia_we')
    await saveBody(lia, { weight: 90, target: 80 })
    await weeks(lia, [90, 90.2, 90.1], [89.4, 89.5, 89.3])
    const r = await rpc<any>(db, lia, 'claim_wellness')
    expect(r.awarded.find((a: any) => a.kind === 'progress')).toMatchObject({ points: 10 })
    expect((await rpc<any>(db, lia, 'claim_wellness')).total).toBe(0)
  })

  it('dimagrire troppo in fretta, o salire, non dà punti', async () => {
    const max = await mkUser(db, 'max_we')
    await saveBody(max, { weight: 90, target: 80 })
    await weeks(max, [92, 92, 92], [89, 89, 89]) // -3 kg a settimana
    expect((await rpc<any>(db, max, 'claim_wellness')).total).toBe(0)
    const neo = await mkUser(db, 'neo_we')
    await saveBody(neo, { weight: 90, target: 80 })
    await weeks(neo, [90, 90, 90], [90.5, 90.6, 90.4])
    expect((await rpc<any>(db, neo, 'claim_wellness')).total).toBe(0)
  })

  it('mettere massa: media in salita di 0,05-0,8 kg', async () => {
    const oli = await mkUser(db, 'oli_we')
    await saveBody(oli, { weight: 70, target: 76, kcal: 2700 })
    await weeks(oli, [70, 70.1, 70], [70.4, 70.3, 70.4])
    expect((await rpc<any>(db, oli, 'claim_wellness')).awarded.map((a: any) => a.kind)).toContain('progress')
  })

  it('servono almeno 3 pesate in ciascuna settimana', async () => {
    const pia = await mkUser(db, 'pia_we')
    await saveBody(pia, { weight: 90, target: 80 })
    await weeks(pia, [90, 90.1], [89, 89.1])
    expect((await rpc<any>(db, pia, 'claim_wellness')).total).toBe(0)
  })
})

describe('classifica costanza tra amici', () => {
  it('solo me e i miei amici, in ordine di punti, con serie e conteggi', async () => {
    const x = await mkUser(db, 'x_we')
    const y = await mkUser(db, 'y_we')
    const z = await mkUser(db, 'z_we')
    await befriend(db, x, y)
    for (let d = 1; d <= 3; d++) await weighDay(y, d, 80)
    await rpc(db, y, 'log_weight', 80) // y: 4 pesate → 3 punti oggi... + niente bonus
    await rpc(db, x, 'log_weight', 85)
    await db.query(`insert into public.wellness_points (user_id, day, kind, points) values ($1, public.today_local() - 1, 'diet', 6)`, [y])
    const board = await rpc<any[]>(db, x, 'wellness_leaderboard', 'week')
    expect(board.map((r) => r.username)).toEqual(expect.arrayContaining(['x_we', 'y_we']))
    expect(board.some((r) => r.username === 'z_we')).toBe(false) // z non è amico
    const first = board[0]
    expect(first.username).toBe('y_we')
    expect(first.rank).toBe(1)
    expect(first.diet_days).toBe(1)
    expect(first.streak).toBe(4)
    expect(board.find((r) => r.is_me).username).toBe('x_we')
    void z
  })

  it('periodi diversi e periodo non valido', async () => {
    for (const p of ['week', 'month', 'all']) await rpc(db, ann, 'wellness_leaderboard', p)
    await expect(rpc(db, ann, 'wellness_leaderboard', 'anno')).rejects.toThrow(/invalid_period/)
  })

  it('la classifica non contiene pesi né calorie', async () => {
    const text = JSON.stringify(await rpc(db, bob, 'wellness_leaderboard', 'all')) + JSON.stringify(await rpc(db, bob, 'my_wellness'))
    expect(text).not.toMatch(/weight_kg|kcal|peso/i)
  })
})

describe('sicurezza', () => {
  it('le calorie del piano devono essere plausibili rispetto al fabbisogno', async () => {
    const u = await mkUser(db, 'sec_we')
    await expect(saveBody(u, { kcal: 900 })).rejects.toThrow(/invalid_profile/) // troppo poche per questo profilo
    await expect(saveBody(u, { kcal: 5000 })).rejects.toThrow(/invalid_profile/) // troppe
    await expect(saveBody(u, { kcal: 2000 })).resolves.toBeDefined()
    await expect(rpc(db, u, 'set_daily_kcal_target', 9000)).rejects.toThrow(/invalid_profile/)
    await rpc(db, u, 'set_daily_kcal_target', 2300)
    expect(await rpc(db, u, 'get_body_profile')).toMatchObject({ daily_kcal_target: 2300 })
  })

  it('i punti non si scrivono dall’app e serve il login', async () => {
    await expect(asUser(db, ann, `insert into public.wellness_points (user_id, day, kind, points) values ($1, current_date, 'diet', 50)`, [ann])).rejects.toThrow(/permission denied/i)
    await expect(asUser(db, ann, `select * from public.wellness_points`)).rejects.toThrow(/permission denied/i)
    await expect(asAnon(db, `select public.claim_wellness()`)).rejects.toThrow(/permission denied/i)
    await expect(asAnon(db, `select public.wellness_leaderboard('week')`)).rejects.toThrow(/permission denied/i)
    await expect(asUser(db, ann, `select public.weighin_streak($1)`, [bob])).rejects.toThrow(/permission denied/i)
  })

  it('una sola versione delle funzioni cambiate', async () => {
    for (const fn of ['log_weight', 'save_body_profile']) {
      const { rows } = await db.query(`select count(*)::int as n from pg_proc where proname = $1`, [fn])
      expect(rows[0]).toEqual({ n: 1 })
    }
  })
})

describe('pasti al giorno', () => {
  it('di partenza 4; si cambia da 1 a 4 e si rilegge', async () => {
    const u = await mkUser(db, 'mpd_we')
    await saveBody(u)
    expect(await rpc(db, u, 'get_body_profile')).toMatchObject({ meals_per_day: 4 })
    await rpc(db, u, 'set_meals_per_day', 2)
    expect(await rpc(db, u, 'get_body_profile')).toMatchObject({ meals_per_day: 2 })
    await expect(rpc(db, u, 'set_meals_per_day', 0)).rejects.toThrow(/invalid_values/)
    await expect(rpc(db, u, 'set_meals_per_day', 5)).rejects.toThrow(/invalid_values/)
  })

  it('chi fa due pasti abbondanti prende i punti "calorie giuste" con due pasti', async () => {
    const two = await mkUser(db, 'two_we')
    await saveBody(two, { kcal: 2000 })
    await rpc(db, two, 'set_meals_per_day', 2)
    await meals(two, 1, [1000, 1000])
    expect((await rpc<any>(db, two, 'claim_wellness')).total).toBe(6)

    const four = await mkUser(db, 'four_we')
    await saveBody(four, { kcal: 2000 })
    await meals(four, 1, [1000, 1000]) // con 4 pasti al giorno due soli pasti non bastano
    expect((await rpc<any>(db, four, 'claim_wellness')).total).toBe(0)
  })

  it('chi fa un solo pasto: ne basta uno', async () => {
    const one = await mkUser(db, 'one_we')
    await saveBody(one, { kcal: 2000 })
    await rpc(db, one, 'set_meals_per_day', 1)
    await meals(one, 1, [2050])
    expect((await rpc<any>(db, one, 'claim_wellness')).total).toBe(6)
  })

  it('serve il login e un profilo', async () => {
    await expect(asAnon(db, `select public.set_meals_per_day(2)`)).rejects.toThrow(/permission denied/i)
  })
})
