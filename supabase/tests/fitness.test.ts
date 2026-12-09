import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { asAnon, asUser, befriend, createDb, mkUser, rpc, type Db } from './harness.ts'

let db: Db
let ann: string
let bob: string

const profile = (over: Record<string, unknown> = {}) => ({
  sex: 'male', age: 30, height: 180, weight: 90, target: 80, activity: 'light', level: 'beginner', days: 3, pace: 'normal', cheat: 1, extra: 600,
  ...over,
})
const save = (uid: string, o: Record<string, unknown> = {}) => {
  const p = profile(o)
  return rpc<any>(db, uid, 'save_body_profile', p.sex, p.age, p.height, p.weight, p.target, p.activity, p.level, p.days, p.pace, p.cheat, p.extra)
}
const addMeal = (uid: string, name: string, kcal: number, extra: Partial<{ grams: number | null; source: string; items: unknown }> = {}) =>
  rpc<any>(db, uid, 'add_meal', name, kcal, extra.grams ?? null, null, null, null, extra.source ?? 'photo', JSON.stringify(extra.items ?? []))

beforeAll(async () => {
  db = await createDb()
  ann = await mkUser(db, 'ann_fit')
  bob = await mkUser(db, 'bob_fit')
  await befriend(db, ann, bob)
}, 60_000)
afterAll(() => db.close())

describe('profilo del corpo', () => {
  it('prima di compilarlo non c’è nulla', async () => {
    expect(await rpc(db, ann, 'get_body_profile')).toBeNull()
  })

  it('si salva e si rilegge con l’età (non con l’anno di nascita)', async () => {
    const saved = await save(ann)
    expect(saved).toMatchObject({ sex: 'male', age: 30, height_cm: 180, weight_kg: 90, target_weight_kg: 80, workout_days: 3, cheat_meals_per_week: 1 })
    expect(await rpc(db, ann, 'get_body_profile')).toMatchObject({ age: 30, level: 'beginner' })
  })

  it('salvare di nuovo aggiorna senza duplicare', async () => {
    await save(ann, { weight: 88 })
    expect(await rpc(db, ann, 'get_body_profile')).toMatchObject({ weight_kg: 88 })
    const { rows } = await db.query(`select count(*)::int as n from public.body_profiles where user_id = $1`, [ann])
    expect(rows[0]).toEqual({ n: 1 })
  })

  it('il peso del profilo finisce nello storico (uno al giorno)', async () => {
    await save(ann, { weight: 87.5 })
    const hist = await rpc<any[]>(db, ann, 'weight_history', 30)
    expect(hist).toHaveLength(1)
    expect(Number(hist[0].weight_kg)).toBe(87.5)
  })

  it('log_weight aggiorna storico e peso attuale', async () => {
    await rpc(db, ann, 'log_weight', 86.2)
    expect(await rpc(db, ann, 'get_body_profile')).toMatchObject({ weight_kg: 86.2 })
    expect(Number((await rpc<any[]>(db, ann, 'weight_history', 30))[0].weight_kg)).toBe(86.2)
  })

  it('rifiuta valori fuori scala', async () => {
    await expect(save(bob, { age: 10 })).rejects.toThrow(/invalid_profile/)
    await expect(save(bob, { height: 300 })).rejects.toThrow(/invalid_profile/)
    await expect(save(bob, { sex: 'x' })).rejects.toThrow(/invalid_profile/)
    await expect(save(bob, { days: 7 })).rejects.toThrow(/invalid_profile/)
    await expect(save(bob, { cheat: 8 })).rejects.toThrow(/invalid_profile/)
    await expect(save(bob, { pace: 'turbo' })).rejects.toThrow(/invalid_profile/)
    await expect(rpc(db, bob, 'log_weight', 5)).rejects.toThrow(/invalid_values/)
  })

  it('rifiuta un obiettivo sotto il peso sano', async () => {
    await expect(save(bob, { height: 180, weight: 70, target: 55 })).rejects.toThrow(/target_too_low/)
  })

  it('richiede il login', async () => {
    await expect(asAnon(db, `select public.get_body_profile()`)).rejects.toThrow(/permission denied/i)
  })
})

describe('pasti', () => {
  it('si aggiunge e si elenca, con il totale del giorno', async () => {
    await addMeal(ann, 'Risotto allo zafferano', 520, { grams: 320, items: [{ name: 'riso', grams: 180, kcal: 230 }] })
    await addMeal(ann, 'Mela', 80, { source: 'manual' })
    const day = await rpc<any>(db, ann, 'list_meals')
    expect(day.total_kcal).toBe(600)
    expect(day.meals.map((m: any) => m.name)).toEqual(['Risotto allo zafferano', 'Mela'])
    expect(day.meals[0].items).toEqual([{ name: 'riso', grams: 180, kcal: 230 }])
  })

  it('si cancella solo il proprio pasto', async () => {
    const mine = (await rpc<any>(db, ann, 'list_meals')).meals[1].id
    await rpc(db, bob, 'delete_meal', mine) // non è di Bob: non succede nulla
    expect((await rpc<any>(db, ann, 'list_meals')).meals).toHaveLength(2)
    await rpc(db, ann, 'delete_meal', mine)
    expect((await rpc<any>(db, ann, 'list_meals')).total_kcal).toBe(520)
  })

  it('rifiuta valori impossibili', async () => {
    await expect(addMeal(ann, '', 100)).rejects.toThrow(/invalid_values/)
    await expect(addMeal(ann, 'Troppo', 9000)).rejects.toThrow(/invalid_values/)
    await expect(addMeal(ann, 'Negativo', -5)).rejects.toThrow(/invalid_values/)
    await expect(addMeal(ann, 'Strano', 100, { source: 'altro' })).rejects.toThrow(/invalid_values/)
    await expect(addMeal(ann, 'Ingredienti', 100, { items: { a: 1 } })).rejects.toThrow(/invalid_values/)
    await expect(addMeal(ann, 'Ingredienti', 100, { items: Array.from({ length: 21 }, () => ({})) })).rejects.toThrow(/invalid_values/)
  })

  it('limite di pasti al giorno', async () => {
    const carl = await mkUser(db, 'carl_fit')
    for (let i = 0; i < 30; i++) await addMeal(carl, `p${i}`, 10)
    await expect(addMeal(carl, 'uno di troppo', 10)).rejects.toThrow(/too_many_meals/)
  })
})

describe('limite alle analisi con l’IA', () => {
  it('dopo 20 richieste in un’ora scatta il limite', async () => {
    const dan = await mkUser(db, 'dan_fit')
    for (let i = 0; i < 20; i++) await rpc(db, dan, 'consume_ai_quota')
    await expect(rpc(db, dan, 'consume_ai_quota')).rejects.toThrow(/ai_rate_limited/)
    // gli altri non sono toccati
    await expect(rpc(db, bob, 'consume_ai_quota')).resolves.toBeDefined()
  })

  it('le richieste vecchie di più di un’ora non contano per il limite orario', async () => {
    const eve = await mkUser(db, 'eve_fit')
    await db.query(`insert into public.ai_requests (user_id, created_at) select $1, now() - interval '2 hours' from generate_series(1, 20)`, [eve])
    await expect(rpc(db, eve, 'consume_ai_quota')).resolves.toBeDefined()
  })

  it('limite giornaliero', async () => {
    const fay = await mkUser(db, 'fay_fit')
    await db.query(`insert into public.ai_requests (user_id, created_at) select $1, now() - interval '3 hours' from generate_series(1, 60)`, [fay])
    await expect(rpc(db, fay, 'consume_ai_quota')).rejects.toThrow(/ai_rate_limited/)
  })
})

describe('privacy: i dati di salute sono solo miei', () => {
  it('nemmeno un amico può leggere le tabelle', async () => {
    for (const table of ['body_profiles', 'weight_log', 'meals', 'ai_requests']) {
      await expect(asUser(db, bob, `select * from public.${table}`)).rejects.toThrow(/permission denied/i)
    }
  })

  it('nessuno può scrivere direttamente (nemmeno sulle proprie righe)', async () => {
    await expect(asUser(db, ann, `update public.body_profiles set weight_kg = 50 where user_id = $1`, [ann])).rejects.toThrow(/permission denied/i)
    await expect(asUser(db, ann, `insert into public.meals (user_id, day, name, kcal, source) values ($1, current_date, 'x', 1, 'manual')`, [ann])).rejects.toThrow(/permission denied/i)
    await expect(asUser(db, ann, `delete from public.weight_log`)).rejects.toThrow(/permission denied/i)
  })

  it('anche un anonimo non vede nulla e non chiama le funzioni', async () => {
    await expect(asAnon(db, `select * from public.meals`)).rejects.toThrow(/permission denied/i)
    await expect(asAnon(db, `select public.list_meals()`)).rejects.toThrow(/permission denied/i)
    await expect(asAnon(db, `select public.consume_ai_quota()`)).rejects.toThrow(/permission denied/i)
  })

  it('Bob legge solo i propri pasti, mai quelli di Ann', async () => {
    const bobDay = await rpc<any>(db, bob, 'list_meals')
    expect(bobDay.meals.every((m: any) => m.name !== 'Risotto allo zafferano')).toBe(true)
    expect(await rpc(db, bob, 'get_body_profile')).toBeNull()
  })

  it('classifica e statistiche non contengono peso o calorie', async () => {
    const text = JSON.stringify(await rpc(db, bob, 'leaderboard', 'week')) + JSON.stringify(await rpc(db, bob, 'my_stats'))
    expect(text).not.toMatch(/weight|kcal|meal/i)
  })
})
