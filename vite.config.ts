import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv, type Plugin } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'
import { createApi, envConfig, toMiddleware } from './server/api.js'

/** To samo API co na serwerze, dostępne podczas pracy z `npm run dev`. */
const chatApi = (): Plugin => ({
  name: 'meldbot-api',
  configureServer(server) {
    const env = loadEnv(server.config.mode, server.config.root, '')
    server.middlewares.use(toMiddleware(createApi({ getConfig: () => envConfig(env), password: env.MELDBOT_PASSWORD })))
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
        globPatterns: ['**/*.{js,css,html,svg,png,ico,woff2}'],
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
        background_color: '#121212',
        theme_color: '#121212',
        icons: [
          { src: 'pwa-192x192.png', sizes: '192x192', type: 'image/png' },
          { src: 'pwa-512x512.png', sizes: '512x512', type: 'image/png' },
          { src: 'maskable-icon-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
    }),
  ],
})
