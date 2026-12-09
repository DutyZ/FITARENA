import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { buildSetupSql, parseGameRules, rulesToSql } from '../../scripts/gameRules.ts'
import { asUser, createDbFromSetup, mkUser, submit } from './harness.ts'

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const read = (f: string) => readFileSync(join(root, f), 'utf8')

describe('supabase/setup.sql — il file unico da incollare in Supabase', () => {
  it('è aggiornato rispetto a schema.sql e GAME.md (altrimenti: npm run game:sql)', () => {
    const expected = buildSetupSql(read('supabase/schema.sql'), rulesToSql(parseGameRules(read('GAME.md'))))
    expect(read('supabase/setup.sql')).toBe(expected)
  })

  it('non contiene begin/commit (l\'editor di Supabase esegue già tutto insieme)', () => {
    expect(read('supabase/setup.sql')).not.toMatch(/^(begin|commit);/m)
  })

  it('su un database VUOTO installa tutto e restituisce la riga di controllo', async () => {
    const { db, lastResult } = await createDbFromSetup()
    try {
      expect(lastResult).toMatchObject({ esercizi: 4, livelli: 10, badge: 16, impostazioni: 6, esito: "tutto pronto: ora puoi usare l'app" })
    } finally {
      await db.close()
    }
  }, 60_000)

  it('si può rieseguire due volte senza errori né duplicati', async () => {
    const { db } = await createDbFromSetup()
    try {
      const again = await db.exec(read('supabase/setup.sql'))
      expect(again[again.length - 1].rows[0]).toMatchObject({ esercizi: 4, livelli: 10, badge: 16 })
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
