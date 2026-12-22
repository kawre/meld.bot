import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv, type Plugin } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'
import { createChat } from './core/chat.js'
import { createProviders } from './providers/index.js'
import { createApi, toMiddleware } from './server/api.js'
import { createEnvSettings } from './server/env.js'

/** To samo API co na serwerze, dostępne podczas pracy z `npm run dev`. */
const chatApi = (): Plugin => ({
  name: 'meldbot-api',
  configureServer(server) {
    const env = loadEnv(server.config.mode, server.config.root, '')
    const providers = createProviders()
    const chat = createChat({ providers, settings: createEnvSettings(env, providers) })
    server.middlewares.use(toMiddleware(createApi({ chat, password: env.MELDBOT_PASSWORD })))
  },
})

export default defineConfig({
  plugins: [
    react(),
    chatApi(),
    VitePWA({
      // Aktualizację zatwierdza użytkownik, żeby odświeżenie nie przerwało odpowiedzi.
      registerType: 'prompt',
      // Rejestrujemy sami w main.tsx, bo Electron nie potrzebuje service workera.
      injectRegister: false,
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,webp,ico,woff2}'],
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
        background_color: '#0e0e0e',
        theme_color: '#0e0e0e',
        icons: [
          { src: 'pwa-192x192.png', sizes: '192x192', type: 'image/png' },
          { src: 'pwa-512x512.png', sizes: '512x512', type: 'image/png' },
          { src: 'maskable-icon-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
    }),
  ],
})
