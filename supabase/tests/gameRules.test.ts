import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { parseGameRules, parseTables, rulesToSql } from '../../scripts/gameRules.ts'

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const gameMd = readFileSync(join(root, 'GAME.md'), 'utf8')

describe('GAME.md → regole', () => {
  const rules = parseGameRules(gameMd)

  it('legge le 6 regole di punteggio: 1 punto per ripetizione, plank 1 punto ogni 5 s', () => {
    expect(rules.exercises.map((e) => e.id)).toEqual(['pushup', 'squat', 'situp', 'plank', 'lunge', 'bridge'])
    for (const id of ['pushup', 'squat', 'situp', 'lunge', 'bridge']) {
      expect(rules.exercises.find((e) => e.id === id)).toMatchObject({ kind: 'reps', pointsPerValidRep: 1, secondsPerPoint: null })
    }
    expect(rules.exercises.find((e) => e.id === 'plank')).toMatchObject({ kind: 'hold', secondsPerPoint: 5 })
  })

  it('legge livelli, badge e impostazioni', () => {
    expect(rules.levels).toHaveLength(10)
    expect(rules.levels[0]).toEqual({ level: 1, name: 'Rookie', minPoints: 0 })
    expect(rules.badges.length).toBeGreaterThanOrEqual(10)
    expect(rules.badges[0]).toMatchObject({ code: 'first_workout', icon: '🎯', metric: 'workouts', threshold: 1, sort: 1 })
    expect(rules.settings.find((s) => s.key === 'app_timezone')?.value).toBe('Europe/Rome')
  })

  it('supabase/game_rules.sql è aggiornato rispetto a GAME.md (altrimenti: npm run game:sql)', () => {
    expect(readFileSync(join(root, 'supabase', 'game_rules.sql'), 'utf8')).toBe(rulesToSql(rules))
  })

  it('l’SQL è idempotente (upsert) e usa una transazione', () => {
    const sql = rulesToSql(rules)
    expect(sql).toMatch(/^begin;/m)
    expect(sql).toMatch(/commit;\s*$/)
    expect(sql).toContain('on conflict (exercise) do update')
    expect(sql).toContain('on conflict (code) do update')
    expect(sql).toContain('on conflict (key) do update')
  })
})

describe('modificare GAME.md cambia l’SQL', () => {
  it('un punteggio cambiato finisce nell’SQL', () => {
    const md = gameMd.replace('| Piegamenti | pushup | reps | 1 | – |', '| Piegamenti | pushup | reps | 2 | – |')
    expect(rulesToSql(parseGameRules(md))).toContain(`('pushup', 'Piegamenti', 'reps', 2, null)`)
  })

  it('un apostrofo nei testi viene protetto', () => {
    const md = gameMd.replace('Primo passo', "L'inizio")
    expect(rulesToSql(parseGameRules(md))).toContain(`'L''inizio'`)
  })

  it('un nuovo badge si aggiunge con una riga', () => {
    const md = gameMd.replace('| points_1000 |', '| squat_king | 👑 | Re dello squat | 300 ripetizioni | valid_reps | 300 |\n| points_1000 |')
    const parsed = parseGameRules(md)
    expect(parsed.badges.map((b) => b.code)).toContain('squat_king')
    expect(parsed.badges.find((b) => b.code === 'points_1000')?.sort).toBe(parsed.badges.length)
  })
})

describe('errori chiari quando GAME.md è scritto male', () => {
  const broken = (from: string, to: string) => () => parseGameRules(gameMd.replace(from, to))

  it('tabella mancante', () => {
    expect(() => parseGameRules('# vuoto')).toThrow(/tabella "Punteggi" non trovata/)
  })
  it('metrica di un badge sconosciuta', () => {
    expect(broken('| workouts | 1 |', '| tantissimi | 1 |')).toThrow(/metrica "tantissimi"/)
  })
  it('soglia non numerica', () => {
    expect(broken('| valid_reps | 100 |', '| valid_reps | cento |')).toThrow(/soglia del badge reps_100/)
  })
  it('esercizio sconosciuto', () => {
    expect(broken('| Squat | squat |', '| Squat | burpee |')).toThrow(/esercizio "burpee" sconosciuto/)
  })
  it('plank senza secondi per punto', () => {
    expect(broken('| Plank | plank | hold | – | 5 |', '| Plank | plank | hold | – | – |')).toThrow(/serve "Secondi per 1 punto"/)
  })
  it('livelli: il primo deve partire da 0 e i punti devono crescere', () => {
    expect(broken('| 1 | Rookie | 0 |', '| 1 | Rookie | 10 |')).toThrow(/livello 1 deve partire da 0/)
    expect(broken('| 3 | Atleta | 150 |', '| 3 | Atleta | 40 |')).toThrow(/devono crescere/)
    expect(broken('| 3 | Atleta | 150 |', '| 4 | Atleta | 150 |')).toThrow(/numerati 1, 2, 3/)
  })
  it('impostazione mancante o non numerica', () => {
    expect(broken('| max_plank_seconds | 3600 |', '| max_plank_seconds | tanto |')).toThrow(/max_plank_seconds/)
    expect(broken('| app_timezone | Europe/Rome |', '| fuso | Europe/Rome |')).toThrow(/manca l'impostazione "app_timezone"/)
  })
  it('badge duplicato', () => {
    expect(broken('| workouts_10 |', '| first_workout |')).toThrow(/badge duplicato/)
  })
})

describe('parseTables', () => {
  it('ignora il testo che non è una tabella', () => {
    const t = parseTables('ciao\n\n| A | B |\n| --- | --- |\n| 1 | 2 |\n\nfine')
    expect(t).toEqual([{ header: ['A', 'B'], rows: [['1', '2']] }])
  })
})
