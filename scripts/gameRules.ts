// Legge le tabelle di GAME.md e le trasforma in SQL. Usato da `npm run game:sql` e dai test.

export interface ExerciseRule {
  label: string
  id: string
  kind: 'reps' | 'hold'
  pointsPerValidRep: number
  secondsPerPoint: number | null
}
export interface LevelRule {
  level: number
  name: string
  minPoints: number
}
export interface BadgeRule {
  code: string
  icon: string
  name: string
  description: string
  metric: string
  threshold: number
  sort: number
}
export interface SettingRule {
  key: string
  value: string
  note: string
}
export interface GameRules {
  exercises: ExerciseRule[]
  levels: LevelRule[]
  badges: BadgeRule[]
  settings: SettingRule[]
}

const EXERCISE_IDS = ['pushup', 'squat', 'situp', 'plank', 'lunge', 'bridge']
const BADGE_METRICS = ['workouts', 'valid_reps', 'points', 'plank_seconds', 'streak', 'clean_reps', 'exercises']
const INT_SETTINGS = ['streak_min_points', 'max_reps_per_workout', 'max_workout_seconds', 'max_plank_seconds', 'max_workouts_per_hour', 'manual_points_percent', 'manual_daily_points_cap']

interface Table {
  header: string[]
  rows: string[][]
}

/** Tutte le tabelle markdown del testo (righe che iniziano con "|"). */
export function parseTables(md: string): Table[] {
  const tables: Table[] = []
  let block: string[] = []
  const flush = () => {
    if (block.length >= 2) {
      const cells = block.map((line) =>
        line
          .trim()
          .replace(/^\||\|$/g, '')
          .split('|')
          .map((c) => c.trim()),
      )
      // la seconda riga è il separatore (---)
      if (cells[1].every((c) => /^:?-{2,}:?$/.test(c))) tables.push({ header: cells[0], rows: cells.slice(2) })
    }
    block = []
  }
  for (const line of md.split(/\r?\n/)) {
    if (line.trim().startsWith('|')) block.push(line)
    else flush()
  }
  flush()
  return tables
}

function findTable(tables: Table[], header: string[], name: string): Table {
  const t = tables.find((x) => x.header.length === header.length && header.every((h, i) => x.header[i] === h))
  if (!t) throw new Error(`GAME.md: tabella "${name}" non trovata (intestazione attesa: | ${header.join(' | ')} |)`)
  return t
}

function int(value: string, what: string): number {
  if (!/^-?\d+$/.test(value.trim())) throw new Error(`GAME.md: ${what} deve essere un numero intero, trovato "${value}"`)
  return Number(value)
}

const isDash = (v: string) => v.trim() === '–' || v.trim() === '-' || v.trim() === ''

export function parseGameRules(md: string): GameRules {
  const tables = parseTables(md)

  const exercises = findTable(tables, ['Esercizio', 'Id', 'Tipo', 'Punti per ripetizione valida', 'Secondi per 1 punto'], 'Punteggi').rows.map(
    (r): ExerciseRule => {
      const [label, id, kind, pts, secs] = r
      if (!EXERCISE_IDS.includes(id)) throw new Error(`GAME.md: esercizio "${id}" sconosciuto (validi: ${EXERCISE_IDS.join(', ')})`)
      if (kind !== 'reps' && kind !== 'hold') throw new Error(`GAME.md: tipo "${kind}" di ${id} non valido (reps o hold)`)
      const pointsPerValidRep = isDash(pts) ? 0 : int(pts, `punti per ripetizione di ${id}`)
      const secondsPerPoint = isDash(secs) ? null : int(secs, `secondi per punto di ${id}`)
      if (kind === 'hold' && (secondsPerPoint === null || secondsPerPoint <= 0)) {
        throw new Error(`GAME.md: ${id} è di tipo hold: serve "Secondi per 1 punto" maggiore di 0`)
      }
      if (pointsPerValidRep < 0) throw new Error(`GAME.md: i punti di ${id} non possono essere negativi`)
      return { label, id, kind, pointsPerValidRep, secondsPerPoint }
    },
  )
  const ids = new Set(exercises.map((e) => e.id))
  const missing = EXERCISE_IDS.filter((id) => !ids.has(id))
  if (missing.length) throw new Error(`GAME.md: mancano gli esercizi: ${missing.join(', ')}`)

  const levels = findTable(tables, ['Livello', 'Nome', 'Punti minimi'], 'Livelli').rows.map(
    (r): LevelRule => ({ level: int(r[0], 'livello'), name: r[1], minPoints: int(r[2], `punti minimi del livello ${r[0]}`) }),
  )
  if (levels.length === 0) throw new Error('GAME.md: la tabella dei livelli è vuota')
  levels.forEach((l, i) => {
    if (l.level !== i + 1) throw new Error(`GAME.md: i livelli devono essere numerati 1, 2, 3... (trovato ${l.level} alla riga ${i + 1})`)
    if (i > 0 && l.minPoints <= levels[i - 1].minPoints) throw new Error(`GAME.md: i punti minimi devono crescere (livello ${l.level})`)
  })
  if (levels[0].minPoints !== 0) throw new Error('GAME.md: il livello 1 deve partire da 0 punti')

  const badges = findTable(tables, ['Id', 'Icona', 'Nome', 'Descrizione', 'Metrica', 'Soglia'], 'Badge').rows.map(
    (r, i): BadgeRule => {
      const [code, icon, name, description, metric, threshold] = r
      if (!/^[a-z0-9_]+$/.test(code)) throw new Error(`GAME.md: id badge "${code}" non valido (solo minuscole, numeri e _)`)
      if (!BADGE_METRICS.includes(metric)) throw new Error(`GAME.md: metrica "${metric}" del badge ${code} sconosciuta (${BADGE_METRICS.join(', ')})`)
      const t = int(threshold, `soglia del badge ${code}`)
      if (t <= 0) throw new Error(`GAME.md: la soglia del badge ${code} deve essere maggiore di 0`)
      return { code, icon, name, description, metric, threshold: t, sort: i + 1 }
    },
  )
  const codes = badges.map((b) => b.code)
  const dup = codes.find((c, i) => codes.indexOf(c) !== i)
  if (dup) throw new Error(`GAME.md: badge duplicato: ${dup}`)

  const settings = findTable(tables, ['Impostazione', 'Valore', 'Note'], 'Impostazioni').rows.map(
    (r): SettingRule => {
      const [key, value, note] = r
      if (INT_SETTINGS.includes(key)) int(value, key)
      if (key === 'app_timezone' && !/^[A-Za-z_]+(\/[A-Za-z_+\-0-9]+)*$/.test(value)) throw new Error(`GAME.md: fuso orario "${value}" non valido`)
      return { key, value, note }
    },
  )
  for (const key of [...INT_SETTINGS, 'app_timezone']) {
    if (!settings.some((s) => s.key === key)) throw new Error(`GAME.md: manca l'impostazione "${key}"`)
  }

  return { exercises, levels, badges, settings }
}

const q = (s: string) => `'${s.replace(/'/g, "''")}'`

/** SQL idempotente: si può eseguire quante volte si vuole, sempre con lo stesso risultato. */
export function rulesToSql(r: GameRules): string {
  const out: string[] = []
  out.push('-- ════════════════════════════════════════════════════════════════════')
  out.push('-- FILE GENERATO da GAME.md con `npm run game:sql`: NON modificarlo a mano.')
  out.push('-- Esegui: Dashboard Supabase → SQL Editor → incolla → Run (si può rieseguire).')
  out.push('-- ════════════════════════════════════════════════════════════════════')
  out.push('begin;', '')

  out.push('insert into public.exercise_rules (exercise, label, kind, points_per_valid_rep, seconds_per_point) values')
  out.push(
    r.exercises
      .map((e) => `  (${q(e.id)}, ${q(e.label)}, ${q(e.kind)}, ${e.pointsPerValidRep}, ${e.secondsPerPoint ?? 'null'})`)
      .join(',\n'),
  )
  out.push(
    'on conflict (exercise) do update set label = excluded.label, kind = excluded.kind,',
    '  points_per_valid_rep = excluded.points_per_valid_rep, seconds_per_point = excluded.seconds_per_point;',
    '',
  )

  out.push('delete from public.levels;')
  out.push('insert into public.levels (level, name, min_points) values')
  out.push(r.levels.map((l) => `  (${l.level}, ${q(l.name)}, ${l.minPoints})`).join(',\n') + ';', '')

  out.push('insert into public.badges (code, name, description, icon, metric, threshold, sort) values')
  out.push(r.badges.map((b) => `  (${q(b.code)}, ${q(b.name)}, ${q(b.description)}, ${q(b.icon)}, ${q(b.metric)}, ${b.threshold}, ${b.sort})`).join(',\n'))
  out.push(
    'on conflict (code) do update set name = excluded.name, description = excluded.description, icon = excluded.icon,',
    '  metric = excluded.metric, threshold = excluded.threshold, sort = excluded.sort;',
    '',
  )

  out.push('insert into public.game_settings (key, value, note) values')
  out.push(r.settings.map((s) => `  (${q(s.key)}, ${q(s.value)}, ${q(s.note)})`).join(',\n'))
  out.push('on conflict (key) do update set value = excluded.value, note = excluded.note;', '')

  out.push('commit;', '')
  return out.join('\n')
}

/**
 * UN SOLO file da incollare nell'SQL Editor di Supabase: schema + sicurezza + funzioni + dati personali (corpo, pasti) + regole di gioco.
 * Niente begin/commit (l'editor esegue già tutto insieme) e, in fondo, una riga di controllo con i conteggi.
 */
export function buildSetupSql(schemaSql: string, extraSqls: readonly string[], rulesSql: string): string {
  const rules = rulesSql
    .replace(/^begin;\r?\n/m, '')
    .replace(/^commit;\r?\n?/m, '')
    .trim()
  return [
    '-- ════════════════════════════════════════════════════════════════════════════',
    '-- FitArena — INSTALLAZIONE COMPLETA DEL DATABASE (un solo file)',
    '--',
    '-- Come usarlo: Supabase → SQL Editor → New query → incolla TUTTO → Run.',
    '-- Alla fine deve comparire una riga con: esercizi = 6, livelli = 10, badge = 17 (o più, se ne hai aggiunti).',
    '-- Si può rieseguire senza danni. File GENERATO (schema.sql + fitness.sql + wellness.sql + invites.sql + challenges.sql + regole di GAME.md): non modificarlo a mano,',
    '-- rigeneralo con `npm run game:sql`.',
    '-- ════════════════════════════════════════════════════════════════════════════',
    '',
    schemaSql.trim(),
    '',
    ...extraSqls.flatMap((sql) => [sql.trim(), '']),
    rules,
    '',
    '-- ───────────── Controllo finale ─────────────',
    'select',
    "  (select count(*) from public.exercise_rules) as esercizi,",
    "  (select count(*) from public.levels)          as livelli,",
    "  (select count(*) from public.badges)          as badge,",
    "  (select count(*) from public.game_settings)   as impostazioni,",
    "  'tutto pronto: ora puoi usare l''app' as esito;",
    '',
  ].join('\n')
}
