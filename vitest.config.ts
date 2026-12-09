import { defineConfig } from 'vitest/config'

// Configurazione separata da vite.config.ts: nei test non servono PWA, HTTPS ecc.
export default defineConfig({
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts', 'supabase/tests/**/*.test.ts'],
  },
})
