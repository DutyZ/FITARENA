import { createClient, type SupabaseClient } from '@supabase/supabase-js'

// Le due chiavi stanno in .env (vedi docs/SUPABASE.md). Qui va SOLO la chiave anon/publishable:
// la sicurezza è nelle policy del database, non nel nascondere la chiave.
const url = import.meta.env.VITE_SUPABASE_URL?.trim()
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY?.trim()

/** false finché .env non è compilato: l'app mostra la schermata di configurazione. */
export const isSupabaseConfigured = Boolean(url && anonKey)

export const supabase: SupabaseClient | null = isSupabaseConfigured
  ? createClient(url as string, anonKey as string, {
      auth: { persistSession: true, autoRefreshToken: true },
    })
  : null

export function requireClient(): SupabaseClient {
  if (!supabase) throw new Error('supabase_not_configured')
  return supabase
}
