import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { asAnon, asUser, befriend, createDb, mkUser, rpc, type Db } from './harness.ts'

let db: Db
let ann: string
let bob: string

const profile = (over: Record<string, unknown> = {}) => ({
  sex: 'male', age: 30, height: 180, weight: 90, target: 80, activity: 'light', level: 'beginner', days: 3, perSession: 4, pace: 'normal', cheat: 1, extra: 600,
  ...over,
})
const save = (uid: string, o: Record<string, unknown> = {}) => {
  const p = profile(o)
  return rpc<any>(db, uid, 'save_body_profile', p.sex, p.age, p.height, p.weight, p.target, p.activity, p.level, p.days, p.pace, p.cheat, p.extra, p.perSession)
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

  it('gli esercizi per allenamento si salvano e si rileggono (3-6)', async () => {
    const gus = await mkUser(db, 'gus_fit')
    const saved = await save(gus, { perSession: 6, weight: 80, target: 85 })
    expect(saved).toMatchObject({ exercises_per_session: 6 })
    expect(await rpc(db, gus, 'get_body_profile')).toMatchObject({ exercises_per_session: 6 })
    await expect(save(gus, { perSession: 2 })).rejects.toThrow(/invalid_profile/)
    await expect(save(gus, { perSession: 7 })).rejects.toThrow(/invalid_profile/)
  })

  it('esiste una sola versione della funzione di salvataggio (niente doppioni)', async () => {
    const { rows } = await db.query(`select count(*)::int as n from pg_proc where proname = 'save_body_profile'`)
    expect(rows[0]).toEqual({ n: 1 })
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

describe('pasti recenti, preferiti e settimana', () => {
  let hal: string

  beforeAll(async () => {
    hal = await mkUser(db, 'hal_fit')
    await addMeal(hal, 'Pasta al pomodoro', 480, { grams: 300 })
    await addMeal(hal, 'pasta al pomodoro', 500, { grams: 320 }) // stesso nome: conta l'ultimo
    await addMeal(hal, 'Mela', 80)
    // un pasto di ieri e uno di tre giorni fa, per la settimana
    await db.query(`insert into public.meals (user_id, day, name, kcal, source) values ($1, public.today_local() - 1, 'Cena', 700, 'manual'), ($1, public.today_local() - 3, 'Pranzo', 900, 'manual')`, [hal])
  })

  it('recent_meals: uno per nome (l’ultimo), dal più recente', async () => {
    const recent = await rpc<any[]>(db, hal, 'recent_meals', 8)
    expect(recent.map((m) => m.name.toLowerCase())).toContain('pasta al pomodoro')
    const pasta = recent.filter((m) => m.name.toLowerCase() === 'pasta al pomodoro')
    expect(pasta).toHaveLength(1)
    expect(pasta[0].kcal).toBe(500)
  })

  it('recent_meals rispetta il limite e non mostra i pasti di altri', async () => {
    expect(await rpc<any[]>(db, hal, 'recent_meals', 1)).toHaveLength(1)
    const other = await rpc<any[]>(db, ann, 'recent_meals', 30)
    expect(other.every((m) => m.name !== 'Cena')).toBe(true)
  })

  it('meals_week: un valore per giorno, zero dove non si è mangiato', async () => {
    const week = await rpc<any[]>(db, hal, 'meals_week', 7)
    expect(week).toHaveLength(7)
    const totals = week.map((d) => d.total_kcal)
    expect(totals[6]).toBe(480 + 500 + 80) // oggi
    expect(totals[5]).toBe(700) // ieri
    expect(totals[4]).toBe(0)
    expect(totals[3]).toBe(900) // tre giorni fa
    expect((await rpc<any[]>(db, hal, 'meals_week', 200)).length).toBe(60) // tetto
  })

  it('preferiti: si salvano, si aggiornano per nome, si elencano e si cancellano', async () => {
    await rpc(db, hal, 'save_favorite_meal', 'Colazione', 300, 200, 10, 40, 8)
    await rpc(db, hal, 'save_favorite_meal', 'colazione', 320, 210, 11, 41, 9)
    const list = await rpc<any[]>(db, hal, 'list_favorite_meals')
    expect(list).toHaveLength(1)
    expect(list[0]).toMatchObject({ kcal: 320, grams: 210 })
    await rpc(db, hal, 'delete_favorite_meal', list[0].id)
    expect(await rpc(db, hal, 'list_favorite_meals')).toEqual([])
  })

  it('preferiti: valori non validi e tetto di 30', async () => {
    await expect(rpc(db, hal, 'save_favorite_meal', '', 100, null, null, null, null)).rejects.toThrow(/invalid_values/)
    await expect(rpc(db, hal, 'save_favorite_meal', 'Enorme', 9999, null, null, null, null)).rejects.toThrow(/invalid_values/)
    for (let i = 0; i < 30; i++) await rpc(db, hal, 'save_favorite_meal', `Piatto ${i}`, 100, null, null, null, null)
    await expect(rpc(db, hal, 'save_favorite_meal', 'Il trentunesimo', 100, null, null, null, null)).rejects.toThrow(/too_many_favorites/)
    // aggiornare uno esistente resta possibile
    await rpc(db, hal, 'save_favorite_meal', 'piatto 3', 150, null, null, null, null)
  })

  it('i preferiti non sono di nessun altro e non si cancellano a vicenda', async () => {
    const [mine] = await rpc<any[]>(db, hal, 'list_favorite_meals')
    await rpc(db, bob, 'delete_favorite_meal', mine.id)
    expect((await rpc<any[]>(db, hal, 'list_favorite_meals')).some((f) => f.id === mine.id)).toBe(true)
    expect(await rpc(db, bob, 'list_favorite_meals')).toEqual([])
    await expect(asUser(db, hal, 'select * from public.favorite_meals')).rejects.toThrow(/permission denied/i)
  })
})

describe('esportare e cancellare i propri dati', () => {
  let ivo: string
  let ida: string

  beforeAll(async () => {
    ivo = await mkUser(db, 'ivo_fit')
    ida = await mkUser(db, 'ida_fit')
    await befriend(db, ivo, ida)
    await save(ivo, { weight: 82, target: 78 })
    await addMeal(ivo, 'Cena di prova', 600, { grams: 300 })
    await rpc(db, ivo, 'submit_workout', 'pushup', 10, 1, 30)
    await rpc(db, ivo, 'create_challenge', 'pushup', 3, ['ida_fit'])
    await rpc(db, ida, 'submit_workout', 'squat', 5, 0, 20)
  })

  it('export_my_data contiene i miei dati e nessun dato altrui', async () => {
    const data = await rpc<any>(db, ivo, 'export_my_data')
    expect(data.profilo.username).toBe('ivo_fit')
    expect(data.corpo).toMatchObject({ weight_kg: 82, target_weight_kg: 78 })
    expect(data.allenamenti).toHaveLength(1)
    expect(data.allenamenti[0]).toMatchObject({ esercizio: 'pushup', ripetizioni_valide: 10, punti: 10 })
    expect(data.pasti[0]).toMatchObject({ nome: 'Cena di prova', kcal: 600 })
    expect(data.peso).toHaveLength(1)
    expect(data.amici).toEqual(['ida_fit'])
    expect(JSON.stringify(data)).not.toMatch(/squat/) // l'allenamento della sua amica non c'è
  })

  it('cancellare serve il nome utente giusto', async () => {
    await expect(rpc(db, ivo, 'delete_my_account', 'sbagliato')).rejects.toThrow(/confirmation_mismatch/)
    await expect(rpc(db, ivo, 'delete_my_account', null)).rejects.toThrow(/confirmation_mismatch/)
    expect((await rpc<any>(db, ivo, 'export_my_data')).profilo.username).toBe('ivo_fit')
  })

  it('cancellare l’account toglie tutto, ma non tocca gli altri', async () => {
    await rpc(db, ivo, 'delete_my_account', ' IVO_FIT ')
    for (const [table, col] of [['auth.users', 'id'], ['public.profiles', 'id'], ['public.workouts', 'user_id'], ['public.meals', 'user_id'], ['public.body_profiles', 'user_id'], ['public.weight_log', 'user_id'], ['public.friendships', 'requester_id'], ['public.challenges', 'creator_id'], ['public.challenge_members', 'user_id']] as const) {
      const { rows } = await db.query(`select count(*)::int as n from ${table} where ${col} = $1`, [ivo])
      expect(rows[0], table).toEqual({ n: 0 })
    }
    // la sfida creata da lui sparisce anche per l'amica, i suoi dati restano
    expect(await rpc(db, ida, 'list_challenges')).toEqual([])
    expect((await rpc<any>(db, ida, 'my_stats')).totals.points).toBe(5)
  })

  it('serve il login', async () => {
    await expect(asAnon(db, `select public.export_my_data()`)).rejects.toThrow(/permission denied/i)
    await expect(asAnon(db, `select public.delete_my_account('x')`)).rejects.toThrow(/permission denied/i)
  })
})

describe('tutorial (una volta sola per account)', () => {
  it('all’inizio non l’ho fatto; dopo averlo completato risulta fatto, su qualunque telefono', async () => {
    const t = await mkUser(db, 'tut_fit')
    expect(await rpc(db, t, 'tutorial_status', 1)).toBe(false)
    await rpc(db, t, 'complete_tutorial', 1)
    expect(await rpc(db, t, 'tutorial_status', 1)).toBe(true)
  })

  it('una versione più nuova del tutorial si vede di nuovo, quella vecchia no', async () => {
    const t = await mkUser(db, 'tut2_fit')
    await rpc(db, t, 'complete_tutorial', 2)
    expect(await rpc(db, t, 'tutorial_status', 1)).toBe(true)
    expect(await rpc(db, t, 'tutorial_status', 2)).toBe(true)
    expect(await rpc(db, t, 'tutorial_status', 3)).toBe(false)
    await rpc(db, t, 'complete_tutorial', 1) // rifarlo non fa "tornare indietro"
    expect(await rpc(db, t, 'tutorial_status', 2)).toBe(true)
  })

  it('è personale: uno non lo fa per un altro; versioni assurde sono rifiutate; serve il login', async () => {
    const a = await mkUser(db, 'tut3_fit')
    const b = await mkUser(db, 'tut4_fit')
    await rpc(db, a, 'complete_tutorial', 1)
    expect(await rpc(db, b, 'tutorial_status', 1)).toBe(false)
    await expect(rpc(db, b, 'complete_tutorial', 0)).rejects.toThrow(/invalid_values/)
    await expect(rpc(db, b, 'complete_tutorial', 5000)).rejects.toThrow(/invalid_values/)
    await expect(asAnon(db, `select public.tutorial_status(1)`)).rejects.toThrow(/permission denied/i)
    await expect(asUser(db, a, 'select * from public.onboarding')).rejects.toThrow(/permission denied/i)
  })
})

describe('pasti stimati da una descrizione scritta', () => {
  it('l’origine "text" è accettata e si rilegge; origini sconosciute no', async () => {
    const u = await mkUser(db, 'txt_fit')
    await rpc(db, u, 'add_meal', 'Panino con salame e mozzarella', 620, 220, 24, 55, 32, 'text', JSON.stringify([{ name: 'pane', grams: 100, kcal: 265 }]))
    const day = await rpc<any>(db, u, 'list_meals')
    expect(day.meals[0]).toMatchObject({ name: 'Panino con salame e mozzarella', source: 'text', kcal: 620 })
    await expect(rpc(db, u, 'add_meal', 'X', 100, null, null, null, null, 'altro', '[]')).rejects.toThrow(/invalid_values/)
  })
})
