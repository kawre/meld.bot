import { createHash } from 'node:crypto'
import react from '@vitejs/plugin-react'
import { build as bundle, defineConfig, loadEnv, type Plugin } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'
import { guard, toMiddleware } from './server/api.js'
import { createBackend } from './server/backend.js'
import { plainVault } from './server/settings.js'
import { toCss } from './src/design/css.ts'
import { palette } from './src/design/tokens.ts'

/** The same API as on the server, with a separate database for working with `npm run dev`. */
const chatApi = (): Plugin => ({
  name: 'meldbot-api',
  configureServer(server) {
    const env = loadEnv(server.config.mode, server.config.root, '')
    if (server.config.server.middlewareMode || server.config.plugins.some(({ name }) => name === 'meldbot-desktop-api')) return
    // Only trial data here, so agents may keep files although their programs could reach the key.
    const backend = createBackend({ folder: 'node_modules/.meldbot', env: { MELDBOT_PLAIN_FILES: '1', ...env }, vault: plainVault })
    server.httpServer?.on('close', backend.close)
    server.middlewares.use(toMiddleware(guard(backend.api, { password: env.MELDBOT_PASSWORD, devices: backend.devices })))
  },
})

/** Values from src/design/tokens.ts as a stylesheet of CSS variables. */
const design = (): Plugin => ({
  name: 'meldbot-design',
  resolveId: (id) => (id === 'virtual:design.css' ? `\0${id}` : undefined),
  load: (id) => (id === '\0virtual:design.css' ? toCss() : undefined),
})

const build = (): Plugin => ({
  name: 'meldbot-build',
  apply: 'build',
  transformIndexHtml: {
    order: 'post',
    handler(html, { bundle, path }) {
      if (path !== '/index.html') return
      const id = createHash('sha256').update(html).update(Object.keys(bundle ?? {}).sort().join()).digest('hex').slice(0, 16)
      return [{ tag: 'meta', attrs: { name: 'build', content: id }, injectTo: 'head' }]
    },
  },
})

export default defineConfig({
  // The other pages belong to the desktop app: its "Servers" window and the screen shown while a server loads.
  build: { rolldownOptions: { input: ['index.html', 'servers.html', 'connecting.html'] } },
  plugins: [
    react(),
    design(),
    build(),
    chatApi(),
    {
      name: 'notification-icon',
      apply: 'build',
      async buildStart() {
        const result = await bundle({
          configFile: false, publicDir: false, logLevel: 'silent',
          build: { write: false, lib: { entry: 'src/skin/bloub/notification.ts', formats: ['iife'], name: 'notificationIcon' } },
        })
        const [output] = Array.isArray(result) ? result : [result]
        this.emitFile({ type: 'asset', fileName: 'notification-icon.js', source: output.output[0].code })
      },
    },
    VitePWA({
      // The user confirms the update, so that a refresh does not interrupt a reply.
      registerType: 'prompt',
      // We register it ourselves in main.tsx, because Electron needs no service worker.
      injectRegister: false,
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,webp,ico,woff2}'],
        globIgnores: ['**/servers*', '**/connecting*'],
        navigateFallbackDenylist: [/^\/api\//],
        importScripts: ['notification-icon.js', 'push.js'],
      },
      manifest: {
        id: '/',
        scope: '/',
        name: 'Meldbot',
        short_name: 'Meldbot',
        description: 'A minimalist AI chat',
        lang: 'en',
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
