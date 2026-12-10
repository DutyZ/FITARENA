// Trasforma le regole di GAME.md in supabase/game_rules.sql.
//   node scripts/game-rules-to-sql.ts           → scrive il file
//   node scripts/game-rules-to-sql.ts --check   → controlla solo che il file sia aggiornato
import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { buildSetupSql, parseGameRules, rulesToSql } from './gameRules.ts'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const gamePath = join(root, 'GAME.md')
const sqlPath = join(root, 'supabase', 'game_rules.sql')
const schemaPath = join(root, 'supabase', 'schema.sql')
const extraPaths = ['fitness.sql', 'wellness.sql', 'invites.sql', 'challenges.sql'].map((f) => join(root, 'supabase', f))
const setupPath = join(root, 'supabase', 'setup.sql')

try {
  const sql = rulesToSql(parseGameRules(readFileSync(gamePath, 'utf8')))
  const setup = buildSetupSql(readFileSync(schemaPath, 'utf8'), extraPaths.map((p) => readFileSync(p, 'utf8')), sql)
  const read = (path: string) => {
    try {
      return readFileSync(path, 'utf8')
    } catch {
      return ''
    }
  }
  if (process.argv.includes('--check')) {
    const stale = [
      ['supabase/game_rules.sql', read(sqlPath) !== sql],
      ['supabase/setup.sql', read(setupPath) !== setup],
    ].filter(([, isStale]) => isStale)
    if (stale.length > 0) {
      console.error(`${stale.map(([f]) => f).join(' e ')} non è aggiornato: esegui \`npm run game:sql\``)
      process.exit(1)
    }
    console.log('supabase/game_rules.sql e supabase/setup.sql sono aggiornati')
  } else {
    writeFileSync(sqlPath, sql, 'utf8')
    writeFileSync(setupPath, setup, 'utf8')
    console.log('Scritti supabase/game_rules.sql e supabase/setup.sql')
    console.log("Per installare tutto in una volta: incolla supabase/setup.sql nell'SQL Editor di Supabase e premi Run.")
  }
} catch (err) {
  console.error(err instanceof Error ? err.message : err)
  process.exit(1)
}
