/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Project URL di Supabase, es. https://abcdefghij.supabase.co */
  readonly VITE_SUPABASE_URL?: string
  /** Chiave anon / publishable di Supabase (mai la service_role) */
  readonly VITE_SUPABASE_ANON_KEY?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
