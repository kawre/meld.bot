import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv, type Plugin } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'
import { guard, toMiddleware } from './server/api.js'
import { createBackend } from './server/backend.js'
import { plainVault } from './server/settings.js'
import { toCss } from './src/design/css.ts'
import { palette } from './src/design/tokens.ts'

/** To samo API co na serwerze, z osobną bazą na czas pracy z `npm run dev`. */
const chatApi = (): Plugin => ({
  name: 'meldbot-api',
  configureServer(server) {
    const env = loadEnv(server.config.mode, server.config.root, '')
    if (server.config.server.middlewareMode) return
    const backend = createBackend({ folder: 'node_modules/.meldbot', env, vault: plainVault })
    server.httpServer?.on('close', backend.close)
    server.middlewares.use(toMiddleware(guard(backend.api, { password: env.MELDBOT_PASSWORD })))
  },
})

/** Wartości z src/design/tokens.ts jako arkusz ze zmiennymi CSS. */
const design = (): Plugin => ({
  name: 'meldbot-design',
  resolveId: (id) => (id === 'virtual:design.css' ? `\0${id}` : undefined),
  load: (id) => (id === '\0virtual:design.css' ? toCss() : undefined),
})

export default defineConfig({
  // Druga strona to okno „Serwery” aplikacji na komputer.
  build: { rolldownOptions: { input: ['index.html', 'serwery.html'] } },
  plugins: [
    react(),
    design(),
    chatApi(),
    VitePWA({
      // Aktualizację zatwierdza użytkownik, żeby odświeżenie nie przerwało odpowiedzi.
      registerType: 'prompt',
      // Rejestrujemy sami w main.tsx, bo Electron nie potrzebuje service workera.
      injectRegister: false,
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,webp,ico,woff2}'],
        globIgnores: ['**/serwery*'],
        navigateFallbackDenylist: [/^\/api\//],
      },
      manifest: {
        id: '/',
        scope: '/',
        name: 'Meldbot',
        short_name: 'Meldbot',
        description: 'Minimalistyczny czat AI',
        lang: 'pl',
        display: 'standalone',
        start_url: '/',
        background_color: palette.dark.rail,
        theme_color: palette.dark.rail,
        icons: [
          { src: 'pwa-192x192.png', sizes: '192x192', type: 'image/png' },
          { src: 'pwa-512x512.png', sizes: '512x512', type: 'image/png' },
          { src: 'maskable-icon-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
    }),
  ],
})
