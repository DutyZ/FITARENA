import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { buildSetupSql, parseGameRules, rulesToSql } from '../../scripts/gameRules.ts'
import { asUser, createDbFromSetup, mkUser, rpc, submit } from './harness.ts'

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const read = (f: string) => readFileSync(join(root, f), 'utf8')

describe('supabase/setup.sql — il file unico da incollare in Supabase', () => {
  it('è aggiornato rispetto a schema.sql, fitness.sql e GAME.md (altrimenti: npm run game:sql)', () => {
    const expected = buildSetupSql(read('supabase/schema.sql'), [read('supabase/fitness.sql'), read('supabase/wellness.sql'), read('supabase/invites.sql'), read('supabase/challenges.sql')], rulesToSql(parseGameRules(read('GAME.md'))))
    expect(read('supabase/setup.sql')).toBe(expected)
  })

  it('non contiene begin/commit (l\'editor di Supabase esegue già tutto insieme)', () => {
    expect(read('supabase/setup.sql')).not.toMatch(/^(begin|commit);/m)
  })

  it('su un database VUOTO installa tutto e restituisce la riga di controllo', async () => {
    const { db, lastResult } = await createDbFromSetup()
    try {
      expect(lastResult).toMatchObject({ esercizi: 6, livelli: 10, badge: 17, impostazioni: 6, esito: "tutto pronto: ora puoi usare l'app" })
    } finally {
      await db.close()
    }
  }, 60_000)

  it('si può rieseguire due volte senza errori né duplicati', async () => {
    const { db } = await createDbFromSetup()
    try {
      const again = await db.exec(read('supabase/setup.sql'))
      expect(again[again.length - 1].rows[0]).toMatchObject({ esercizi: 6, livelli: 10, badge: 17 })
    } finally {
      await db.close()
    }
  }, 60_000)

  it('rieseguirlo su un database già in uso NON cancella allenamenti, profilo del corpo né pasti', async () => {
    const { db } = await createDbFromSetup()
    try {
      const u = await mkUser(db, 'dati_veri')
      await submit(db, u, 'pushup', 10, 0, 30)
      await rpc(db, u, 'save_body_profile', 'female', 28, 168, 70, 62, 'light', 'beginner', 3, 'normal', 1, 600, 5)
      await rpc(db, u, 'add_meal', 'Pasta al pomodoro', 480, 300, 14, 80, 9, 'photo', '[]')
      await db.exec(read('supabase/setup.sql'))
      expect((await rpc<any>(db, u, 'my_stats')).totals.points).toBe(10)
      expect(await rpc(db, u, 'get_body_profile')).toMatchObject({ sex: 'female', age: 28, weight_kg: 70 })
      expect((await rpc<any>(db, u, 'list_meals')).total_kcal).toBe(480)
      // e dopo la nuova esecuzione le tabelle private restano chiuse
      await expect(asUser(db, u, 'select * from public.meals')).rejects.toThrow(/permission denied/i)
    } finally {
      await db.close()
    }
  }, 60_000)
  it('dopo l\'installazione funziona davvero: registrazione, salvataggio con punti calcolati dal server, sicurezza', async () => {
    const { db } = await createDbFromSetup()
    try {
      const u = await mkUser(db, 'prova_setup')
      const r = await submit(db, u, 'pushup', 10, 2, 60)
      expect(r.points).toBe(10)
      expect((await submit(db, u, 'plank', 0, 0, 12)).points).toBe(2)
      // i punti non si possono scrivere a mano
      await expect(asUser(db, u, `insert into public.workouts (user_id, exercise, points, day) values ($1, 'pushup', 999, current_date)`, [u])).rejects.toThrow(/permission denied/i)
    } finally {
      await db.close()
    }
  }, 60_000)
})
