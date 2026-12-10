import basicSsl from '@vitejs/plugin-basic-ssl'
import react from '@vitejs/plugin-react'
import { existsSync } from 'node:fs'
import { defineConfig, loadEnv } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'
import { APP_NAMES, editionOf } from './src/editionNames.ts'
import { theme } from './src/theme.ts'

// Applica i colori del tema anche a index.html (evita il lampo bianco all'avvio)
const themeHtml = (appName: string) => ({
  name: 'fitarena-theme-html',
  transformIndexHtml: (html: string) =>
    html
      .replaceAll('__THEME_BG__', theme.bg)
      .replaceAll('__THEME_COLOR__', theme.bg)
      .replaceAll('__APP_NAME__', appName),
})

// https://vite.dev/config/
// `npm run dev:phone` usa --mode phone: aggiunge HTTPS (certificato di sviluppo),
// necessario perché il telefono permetta l'uso della telecamera.
export default defineConfig(({ mode }) => {
  // Edizione: privata (FitArena, di partenza) o pubblica (ValidRep). Si sceglie con VITE_EDITION=public.
  const env = { ...loadEnv(mode, process.cwd(), 'VITE_'), ...process.env }
  const edition = editionOf(env.VITE_EDITION)
  const appName = APP_NAMES[edition]
  return {
  // Nell'edizione pubblica i file statici (icone, pagine legali) vengono da una copia preparata prima della costruzione
  publicDir: edition === 'public' && existsSync('.build-public') ? '.build-public' : 'public',
  plugins: [
    react(),
    mode === 'phone' && basicSsl(),
    themeHtml(appName),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon.svg', 'icons/apple-touch-icon.png'],
      manifest: {
        name: appName,
        short_name: appName,
        description: 'Allenati a corpo libero con i tuoi amici. Conta solo le ripetizioni fatte bene.',
        id: '/',
        lang: 'it',
        categories: ['fitness', 'health', 'sports'],
        start_url: '/',
        scope: '/',
        display: 'standalone',
        orientation: 'any', // gli esercizi a terra si filmano meglio con il telefono in orizzontale
        background_color: theme.bg,
        theme_color: theme.bg,
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          {
            src: 'icons/icon-maskable-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
      },
      // Modello e wasm di MediaPipe (~30 MB) non vanno nella precache del service worker
      workbox: {
        globIgnores: ['mediapipe/**', 'models/**'],
        // Le pagine legali sono file veri: il service worker non deve rimpiazzarle con la pagina dell'app
        navigateFallbackDenylist: [/^\/(privacy|terms|delete-account)\.html$/],
        // Il motore di riconoscimento (wasm + modello, ~30 MB) si scarica la prima volta e poi resta in cache:
        // l'app installata funziona anche offline per allenarsi (per salvare serve la rete).
        runtimeCaching: [
          {
            urlPattern: ({ url }: { url: URL }) => url.pathname.startsWith('/mediapipe/') || url.pathname.startsWith('/models/'),
            handler: 'CacheFirst',
            options: {
              cacheName: 'pose-engine',
              expiration: { maxEntries: 8, maxAgeSeconds: 60 * 60 * 24 * 30 },
              cacheableResponse: { statuses: [200] },
            },
          },
        ],
      },
      // Il service worker resta spento in sviluppo: si prova con build + preview
      devOptions: { enabled: false },
    }),
  ],
}
})
