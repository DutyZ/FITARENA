import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createDb, mkUser, rpc, seed, submit, type Db } from './harness.ts'

let db: Db
beforeAll(async () => {
  db = await createDb()
}, 60_000)
afterAll(async () => {
  await db.close()
})

describe('punti', () => {
  it('1 punto per ripetizione valida: "12 fatti, 10 validi" = 10 punti', async () => {
    const u = await mkUser(db)
    const r = await submit(db, u, 'pushup', 10, 2, 90)
    expect(r.points).toBe(10)
    const { rows } = await db.query('select exercise, valid_reps, rejected_reps, seconds, points, day from public.workouts where user_id = $1', [u])
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({ exercise: 'pushup', valid_reps: 10, rejected_reps: 2, seconds: 90, points: 10 })
  })

  it('squat e addominali: un punto per ripetizione valida', async () => {
    const u = await mkUser(db)
    expect((await submit(db, u, 'squat', 7, 3, 60)).points).toBe(7)
    expect((await submit(db, u, 'situp', 15, 0, 100)).points).toBe(15)
  })

  it('le ripetizioni scartate non danno punti (ma si registrano)', async () => {
    const u = await mkUser(db)
    const r = await submit(db, u, 'squat', 0, 6, 40)
    expect(r.points).toBe(0)
    const { rows } = await db.query<{ rejected_reps: number }>('select rejected_reps from public.workouts where user_id = $1', [u])
    expect(rows[0].rejected_reps).toBe(6)
  })

  it('plank: 1 punto ogni 5 secondi interi', async () => {
    const u = await mkUser(db)
    const cases: [number, number][] = [[4, 0], [5, 1], [12, 2], [59, 11], [60, 12], [300, 60]]
    for (const [seconds, expected] of cases) {
      expect((await submit(db, u, 'plank', 0, 0, seconds)).points, `${seconds} s`).toBe(expected)
    }
  })

  it('le regole cambiate nel database valgono per i nuovi allenamenti, non per quelli già salvati', async () => {
    const u = await mkUser(db)
    await submit(db, u, 'pushup', 10, 0, 30)
    await db.query(`update public.exercise_rules set points_per_valid_rep = 3 where exercise = 'pushup'`)
    try {
      expect((await submit(db, u, 'pushup', 10, 0, 30)).points).toBe(30)
      const { rows } = await db.query<{ points: number }>('select points from public.workouts where user_id = $1 order by created_at', [u])
      expect(rows.map((r) => r.points)).toEqual([10, 30])
    } finally {
      await db.query(`update public.exercise_rules set points_per_valid_rep = 1 where exercise = 'pushup'`)
    }
  })

  it('il plank usa i secondi per punto del database', async () => {
    const u = await mkUser(db)
    await db.query(`update public.exercise_rules set seconds_per_point = 10 where exercise = 'plank'`)
    try {
      expect((await submit(db, u, 'plank', 0, 0, 60)).points).toBe(6)
    } finally {
      await db.query(`update public.exercise_rules set seconds_per_point = 5 where exercise = 'plank'`)
    }
  })
})

describe('validazione dei salvataggi', () => {
  it('rifiuta valori assurdi', async () => {
    const u = await mkUser(db)
    await expect(submit(db, u, 'burpee', 5, 0, 10)).rejects.toThrow(/unknown_exercise/)
    await expect(submit(db, u, 'pushup', -1, 0, 10)).rejects.toThrow(/invalid_values/)
    await expect(submit(db, u, 'pushup', 5, -2, 10)).rejects.toThrow(/invalid_values/)
    await expect(submit(db, u, 'pushup', 5, 0, -10)).rejects.toThrow(/invalid_values/)
    await expect(submit(db, u, 'pushup', 0, 0, 30)).rejects.toThrow(/empty_workout/)
    await expect(submit(db, u, 'pushup', 501, 0, 30)).rejects.toThrow(/too_many_reps/)
    await expect(submit(db, u, 'pushup', 5, 501, 30)).rejects.toThrow(/too_many_reps/)
    await expect(submit(db, u, 'pushup', 5, 0, 14401)).rejects.toThrow(/too_long/)
  })

  it('senza login il salvataggio è rifiutato', async () => {
    await expect(db.query(`select public.submit_workout('pushup', 5, 0, 10)`)).rejects.toThrow(/not_authenticated/)
  })

  it('il plank accetta solo secondi (nessuna ripetizione) e un massimo di 1 ora', async () => {
    const u = await mkUser(db)
    await expect(submit(db, u, 'plank', 5, 0, 30)).rejects.toThrow(/invalid_values/)
    await expect(submit(db, u, 'plank', 0, 2, 30)).rejects.toThrow(/invalid_values/)
    await expect(submit(db, u, 'plank', 0, 0, 0)).rejects.toThrow(/empty_workout/)
    await expect(submit(db, u, 'plank', 0, 0, 3601)).rejects.toThrow(/too_long/)
    expect((await submit(db, u, 'plank', 0, 0, 3600)).points).toBe(720)
  })

  it('limite di salvataggi all’ora', async () => {
    const u = await mkUser(db)
    for (let i = 0; i < 30; i++) await submit(db, u, 'pushup', 1, 0, 5)
    await expect(submit(db, u, 'pushup', 1, 0, 5)).rejects.toThrow(/rate_limited/)
    // un altro utente non è toccato
    const other = await mkUser(db)
    await expect(submit(db, other, 'pushup', 1, 0, 5)).resolves.toBeDefined()
  })

  it('un salvataggio rifiutato non lascia traccia', async () => {
    const u = await mkUser(db)
    await expect(submit(db, u, 'pushup', 600, 0, 30)).rejects.toThrow()
    const { rows } = await db.query('select 1 from public.workouts where user_id = $1', [u])
    expect(rows).toHaveLength(0)
  })
})

describe('livelli', () => {
  it('level_info rispetta le soglie del database', async () => {
    const lv = async (points: number) => (await db.query<{ i: any }>('select public.level_info($1) as i', [points])).rows[0].i
    expect(await lv(0)).toMatchObject({ level: 1, name: 'Rookie', next_level: 2, next_min_points: 50 })
    expect(await lv(49)).toMatchObject({ level: 1 })
    expect(await lv(50)).toMatchObject({ level: 2, name: 'Sprint', min_points: 50, next_min_points: 150 })
    expect(await lv(7999)).toMatchObject({ level: 9 })
    const top = await lv(99999)
    expect(top).toMatchObject({ level: 10, name: 'Mito', next_level: null, next_min_points: null })
  })

  it('il salvataggio segnala il passaggio di livello', async () => {
    const u = await mkUser(db)
    const first = await submit(db, u, 'pushup', 40, 0, 120)
    expect(first.level.level).toBe(1)
    expect(first.leveled_up).toBe(false)
    const second = await submit(db, u, 'pushup', 10, 0, 40) // 40 + 10 = 50 punti
    expect(second.total_points).toBe(50)
    expect(second.level).toMatchObject({ level: 2, name: 'Sprint' })
    expect(second.leveled_up).toBe(true)
    const third = await submit(db, u, 'pushup', 5, 0, 20)
    expect(third.leveled_up).toBe(false)
  })
})

describe('badge', () => {
  const codes = (r: any) => (r.new_badges as { code: string }[]).map((b) => b.code)

  it('il primo allenamento dà il badge "first_workout", una volta sola', async () => {
    const u = await mkUser(db)
    const first = await submit(db, u, 'pushup', 3, 0, 20)
    expect(codes(first)).toContain('first_workout')
    expect(first.new_badges[0]).toMatchObject({ name: 'Primo passo', icon: '🎯' })
    const second = await submit(db, u, 'pushup', 3, 0, 20)
    expect(codes(second)).not.toContain('first_workout')
    const { rows } = await db.query('select 1 from public.user_badges where user_id = $1 and badge_code = $2', [u, 'first_workout'])
    expect(rows).toHaveLength(1)
  })

  it('"Centurione" arriva alla 100ª ripetizione valida totale', async () => {
    const u = await mkUser(db)
    expect(codes(await submit(db, u, 'pushup', 60, 0, 100))).not.toContain('reps_100')
    expect(codes(await submit(db, u, 'squat', 40, 0, 100))).toContain('reps_100')
  })

  it('"Pulito" richiede ripetizioni valide senza nemmeno uno scarto', async () => {
    const dirty = await mkUser(db)
    expect(codes(await submit(db, dirty, 'pushup', 12, 1, 60))).not.toContain('clean_10')
    const clean = await mkUser(db)
    expect(codes(await submit(db, clean, 'pushup', 12, 0, 60))).toContain('clean_10')
  })

  it('il plank da 60 secondi dà il badge, quello da 59 no', async () => {
    const u = await mkUser(db)
    expect(codes(await submit(db, u, 'plank', 0, 0, 59))).not.toContain('plank_60')
    expect(codes(await submit(db, u, 'plank', 0, 0, 60))).toContain('plank_60')
  })

  it('"Completo" dopo aver provato tutti e 4 gli esercizi', async () => {
    const u = await mkUser(db)
    expect(codes(await submit(db, u, 'pushup', 2, 0, 10))).not.toContain('all_rounder')
    await submit(db, u, 'squat', 2, 0, 10)
    await submit(db, u, 'situp', 2, 0, 10)
    expect(codes(await submit(db, u, 'plank', 0, 0, 10))).toContain('all_rounder')
  })

  it('la serie di 3 giorni dà il badge', async () => {
    const u = await mkUser(db)
    await seed(db, u, { points: 5, at: `now() - interval '2 days'` })
    await seed(db, u, { points: 5, at: `now() - interval '1 day'` })
    expect(codes(await submit(db, u, 'pushup', 5, 0, 20))).toContain('streak_3')
  })

  it('le soglie dei badge si possono cambiare dal database', async () => {
    const u = await mkUser(db)
    await db.query(`update public.badges set threshold = 3 where code = 'reps_100'`)
    try {
      expect(codes(await submit(db, u, 'pushup', 3, 0, 10))).toContain('reps_100')
    } finally {
      await db.query(`update public.badges set threshold = 100 where code = 'reps_100'`)
    }
  })
})

describe('serie giornaliera (streak)', () => {
  const streak = async (u: string) => (await rpc<any>(db, u, 'my_stats')).streak

  it('senza allenamenti la serie è 0', async () => {
    const u = await mkUser(db)
    expect(await streak(u)).toEqual({ current: 0, longest: 0, trained_today: false })
  })

  it('oggi, ieri e l’altro ieri = 3', async () => {
    const u = await mkUser(db)
    for (const d of [0, 1, 2]) await seed(db, u, { points: 5, at: `now() - interval '${d} days'` })
    expect(await streak(u)).toEqual({ current: 3, longest: 3, trained_today: true })
  })

  it('se oggi non ti sei ancora allenato la serie di ieri è ancora viva', async () => {
    const u = await mkUser(db)
    for (const d of [1, 2, 3]) await seed(db, u, { points: 5, at: `now() - interval '${d} days'` })
    expect(await streak(u)).toEqual({ current: 3, longest: 3, trained_today: false })
  })

  it('un giorno saltato la azzera, ma il record resta', async () => {
    const u = await mkUser(db)
    for (const d of [2, 3, 4, 5]) await seed(db, u, { points: 5, at: `now() - interval '${d} days'` }) // niente ieri, niente oggi
    expect(await streak(u)).toEqual({ current: 0, longest: 4, trained_today: false })
  })

  it('più allenamenti nello stesso giorno contano come un giorno solo', async () => {
    const u = await mkUser(db)
    await seed(db, u, { points: 5 })
    await seed(db, u, { points: 5 })
    await seed(db, u, { points: 5, at: `now() - interval '1 day'` })
    expect((await streak(u)).current).toBe(2)
  })

  it('un allenamento da 0 punti non fa andare avanti la serie', async () => {
    const u = await mkUser(db)
    await seed(db, u, { points: 5, at: `now() - interval '1 day'` })
    await submit(db, u, 'pushup', 0, 8, 40) // solo scarti = 0 punti
    expect(await streak(u)).toEqual({ current: 1, longest: 1, trained_today: false })
  })

  it('submit_workout restituisce la serie aggiornata', async () => {
    const u = await mkUser(db)
    await seed(db, u, { points: 5, at: `now() - interval '1 day'` })
    const r = await submit(db, u, 'pushup', 5, 0, 20)
    expect(r.streak).toEqual({ current: 2, longest: 2 })
  })
})

describe('my_stats', () => {
  it('riepiloga totali, esercizi, livello, badge e punti di settimana/mese', async () => {
    const u = await mkUser(db)
    await submit(db, u, 'pushup', 10, 2, 60)
    await submit(db, u, 'squat', 20, 0, 90)
    await submit(db, u, 'plank', 0, 0, 65)
    const s = await rpc<any>(db, u, 'my_stats')
    expect(s.totals).toMatchObject({ points: 10 + 20 + 13, valid_reps: 30, rejected_reps: 2, workouts: 3, active_days: 1 })
    expect(s.level).toMatchObject({ level: 1, next_min_points: 50 })
    expect(s.week_points).toBe(43)
    expect(s.month_points).toBe(43)
    const byEx = Object.fromEntries(s.by_exercise.map((e: any) => [e.exercise, e]))
    expect(byEx.pushup).toMatchObject({ workouts: 1, valid_reps: 10, rejected_reps: 2, points: 10, best_reps: 10 })
    expect(byEx.plank).toMatchObject({ kind: 'hold', best_seconds: 65, points: 13 })
    expect(byEx.situp).toMatchObject({ workouts: 0, points: 0 })
    expect(s.badges).toHaveLength(17)
    const earned = s.badges.filter((b: any) => b.earned_at).map((b: any) => b.code)
    expect(earned).toEqual(expect.arrayContaining(['first_workout', 'plank_60']))
    expect(earned).not.toContain('streak_7')
  })

  it('un utente nuovo ha tutto a zero', async () => {
    const u = await mkUser(db)
    const s = await rpc<any>(db, u, 'my_stats')
    expect(s.totals).toMatchObject({ points: 0, workouts: 0 })
    expect(s.level).toMatchObject({ level: 1 })
    expect(s.badges.every((b: any) => b.earned_at === null)).toBe(true)
  })
})
