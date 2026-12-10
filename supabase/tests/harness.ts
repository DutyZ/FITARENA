// Un Postgres vero (PGlite) che imita Supabase: ruoli anon/authenticated, auth.users, auth.uid() e i
// permessi di default che Supabase dà a tutte le tabelle e funzioni. Sopra ci eseguiamo lo schema reale.
import { PGlite } from '@electric-sql/pglite'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')

const SUPABASE_STUBS = `
  create role anon nologin;
  create role authenticated nologin;
  create role service_role nologin bypassrls;

  create schema auth;
  create table auth.users (
    id uuid primary key default gen_random_uuid(),
    email text,
    raw_user_meta_data jsonb
  );
  create function auth.uid() returns uuid language sql stable as $$
    select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
  $$;

  -- come su Supabase: lo schema public è visibile e, di default, tabelle e funzioni sono aperte a tutti.
  -- Lo schema deve riuscire a CHIUDERLE.
  grant usage on schema public to anon, authenticated, service_role;
  grant usage on schema auth to anon, authenticated, service_role;
  alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
  alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
`

export type Db = PGlite

/** Come createDb, ma con il file UNICO setup.sql (quello che l'utente incolla in Supabase). */
export async function createDbFromSetup(): Promise<{ db: PGlite; lastResult: Record<string, unknown> | null }> {
  const db = new PGlite()
  await db.exec(SUPABASE_STUBS)
  const results = await db.exec(readFileSync(join(root, 'setup.sql'), 'utf8'))
  const last = results[results.length - 1]
  return { db, lastResult: (last?.rows[0] as Record<string, unknown>) ?? null }
}

export async function createDb(): Promise<Db> {
  const db = new PGlite()
  await db.exec(SUPABASE_STUBS)
  await db.exec(readFileSync(join(root, 'schema.sql'), 'utf8'))
  await db.exec(readFileSync(join(root, 'fitness.sql'), 'utf8'))
  await db.exec(readFileSync(join(root, 'wellness.sql'), 'utf8'))
  await db.exec(readFileSync(join(root, 'invites.sql'), 'utf8'))
  await db.exec(readFileSync(join(root, 'challenges.sql'), 'utf8'))
  await db.exec(readFileSync(join(root, 'game_rules.sql'), 'utf8'))
  return db
}

let counter = 0

/** Registra un utente (come farebbe Supabase Auth): il trigger crea il profilo. */
export async function mkUser(db: Db, username?: string): Promise<string> {
  const name = username ?? `user_${++counter}_${Math.random().toString(36).slice(2, 6)}`
  const { rows } = await db.query<{ id: string }>(
    `insert into auth.users (email, raw_user_meta_data) values ($1, $2::jsonb) returning id`,
    [`${name}@example.com`, JSON.stringify({ username: name })],
  )
  return rows[0].id
}

/** Esegue una query COME quell'utente loggato (ruolo authenticated, RLS e permessi attivi). */
export async function asUser<T = Record<string, unknown>>(db: Db, uid: string, sql: string, params: unknown[] = []): Promise<T[]> {
  await db.exec(`set role authenticated; select set_config('request.jwt.claim.sub', '${uid}', false)`)
  try {
    return (await db.query<T>(sql, params)).rows
  } finally {
    await db.exec(`reset role; select set_config('request.jwt.claim.sub', '', false)`)
  }
}

/** Come asUser ma senza login (ruolo anon). */
export async function asAnon<T = Record<string, unknown>>(db: Db, sql: string, params: unknown[] = []): Promise<T[]> {
  await db.exec(`set role anon; select set_config('request.jwt.claim.sub', '', false)`)
  try {
    return (await db.query<T>(sql, params)).rows
  } finally {
    await db.exec(`reset role`)
  }
}

/** Chiama una funzione RPC come utente e restituisce il valore (o le righe, per le funzioni "table"). */
export async function rpc<T = any>(db: Db, uid: string, fn: string, ...args: unknown[]): Promise<T> {
  const placeholders = args.map((_, i) => `$${i + 1}`).join(', ')
  const rows = await asUser<Record<string, unknown>>(db, uid, `select * from public.${fn}(${placeholders})`, args)
  // funzioni che restituiscono un solo valore (jsonb, boolean...) hanno una colonna con il nome della funzione
  if (rows.length === 1 && Object.keys(rows[0]).length === 1 && fn in rows[0]) return rows[0][fn] as T
  return rows as T
}

export async function submit(db: Db, uid: string, exercise: string, valid: number, rejected: number, seconds: number) {
  return rpc<any>(db, uid, 'submit_workout', exercise, valid, rejected, seconds)
}

/** Inserisce un allenamento "nel passato" scavalcando le funzioni (solo per preparare i test). */
export async function seed(
  db: Db,
  uid: string,
  w: { exercise?: string; valid?: number; rejected?: number; seconds?: number; points: number; at?: string },
) {
  const at = w.at ?? 'now()'
  await db.query(
    `insert into public.workouts (user_id, exercise, valid_reps, rejected_reps, seconds, points, created_at, day)
     values ($1, $2, $3, $4, $5, $6, (${at}), ((${at}) at time zone 'Europe/Rome')::date)`,
    [uid, w.exercise ?? 'pushup', w.valid ?? w.points, w.rejected ?? 0, w.seconds ?? 0, w.points],
  )
}

/** Rende amici due utenti, con una richiesta accettata. */
export async function befriend(db: Db, a: string, b: string) {
  await db.query(`insert into public.friendships (requester_id, addressee_id, status) values ($1, $2, 'accepted')`, [a, b])
}

/** Un istante nel passato espresso in SQL, nel fuso dell'app (per decidere in che settimana/mese cade). */
export const localTs = (expr: string) => `((${expr}) at time zone 'Europe/Rome')`
export const WEEK_START = `date_trunc('week', now() at time zone 'Europe/Rome')`
export const MONTH_START = `date_trunc('month', now() at time zone 'Europe/Rome')`
