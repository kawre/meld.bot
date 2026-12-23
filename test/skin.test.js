// Wygląd agentów jest za portem: aplikacja zna tylko src/skin/contract.ts i wybraną skórkę.
import assert from 'node:assert/strict'
import { globSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { after, test } from 'node:test'
import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createServer } from 'vite'

const root = path.join(import.meta.dirname, '..')
const servers = []
after(() => Promise.all(servers.map((server) => server.close())))

/** Ładuje prawdziwe komponenty; `skin` podmienia plik, który wybiera wygląd. */
async function load(skin) {
  globalThis.window ??= {}
  globalThis.location ??= new URL('http://localhost/')
  globalThis.matchMedia ??= () => ({ matches: false, addEventListener() {}, removeEventListener() {} })
  const libraries = new Set()
  const server = await createServer({
    root,
    logLevel: 'error',
    appType: 'custom',
    server: { middlewareMode: true, ws: false, watch: null },
    optimizeDeps: { noDiscovery: true },
    plugins: [
      {
        name: 'skin',
        enforce: 'pre',
        async resolveId(source, importer) {
          if (source.startsWith('@')) libraries.add(source)
          if (!skin || !/\/skin$/.test(source)) return
          const found = await this.resolve(source, importer, { skipSelf: true })
          if (found?.id.endsWith('/src/skin/index.ts')) return path.join(root, skin)
        },
      },
    ],
  })
  servers.push(server)
  const from = (file) => server.ssrLoadModule(`/src/${file}`)
  await from('App.tsx')
  return { from, libraries }
}

const draw = (component, props) => renderToStaticMarkup(h(component, props))
const look = { shape: 'ghost', color: '#B49AFF', expression: 'curious' }

test('tylko adapter zna bibliotekę z postaciami', () => {
  const outside = globSync('src/**/*.{ts,tsx,css}', { cwd: root })
    .map((file) => file.replaceAll('\\', '/'))
    .filter((file) => !file.startsWith('src/skin/bloub/') && file !== 'src/skin/index.ts')
  assert.ok(outside.includes('src/components/Agents.tsx'))
  assert.deepEqual(outside.filter((file) => /bloub/i.test(readFileSync(path.join(root, file), 'utf8'))), [])
  assert.doesNotMatch(readFileSync(path.join(root, 'src/skin/index.ts'), 'utf8'), /@meowsora/)
})

test('cała aplikacja działa z innym wyglądem, bez zmian w komponentach', async () => {
  const { from, libraries } = await load('test/letters.tsx')
  assert.deepEqual([...libraries].filter((name) => name.includes('bloub')), [])

  const { Avatar, Face, Welcome } = await from('components/Agents.tsx')
  assert.match(draw(Avatar, { agent: 'byte', size: 20 }), /data-letters="flat".*#58DFBD.*>a</)
  assert.match(draw(Avatar, { agent: 'byte', size: 20, busy: true }), />…</)
  assert.match(draw(Face, { look: { ...look, shape: 'c' }, size: 20 }), />c</)
  assert.match(draw(Welcome, { agent: 'luna', insert() {} }), /data-letters="large"/)
  const { Companion } = await from('components/Companion.tsx')
  assert.match(draw(Companion, { agent: 'atlas', working: true }), /data-letters="companion".*>…</)
  const { LiveAvatar } = await from('components/LiveAvatar.tsx')
  assert.match(draw(LiveAvatar, { agent: 'atlas', size: 20, busy: true }), />a<.*data-letters="working"/)

  const { AgentEditor } = await from('components/AgentEditor.tsx')
  const status = { agents: { meldbot: { provider: 'a', model: 'm' } }, providers: [] }
  const editor = draw(AgentEditor, { status, onStatus() {}, onCreated() {}, onClose() {} })
  assert.equal(editor.match(/aria-label="Kształt \d/g).length, 3)
  assert.match(editor, /aria-label="Kształt 2" aria-pressed="true"/)
})

test('zapisani agenci zachowują wygląd, a nieznany kształt nie psuje postaci', async () => {
  const { from } = await load()
  const { Face } = await from('components/Agents.tsx')
  const { skin } = await from('skin/index.ts')
  const shape = (name) => draw(Face, { look: { ...look, shape: name }, size: 20 }).match(/ d="([^"]+)"/)[1]
  // Te nazwy są już w ustawieniach użytkowników.
  const saved = ['circle', 'pebble', 'squircle', 'capsule', 'triangle', 'hexagon', 'cloud', 'droplet', 'square', 'diamond', 'pentagon', 'ghost', 'jellyfish', 'octopus']
  assert.deepEqual(skin.shapes, saved)
  assert.equal(new Set(saved.map(shape)).size, saved.length)
  assert.equal(shape('nieznany'), shape('circle'))
  assert.match(draw(Face, { look: { shape: 'x', color: 'x', expression: 'x' }, size: 200, plush: true }), /<svg/)
  assert.match(draw(Face, { look: { shape: 'x', color: 'x', expression: 'x' }, size: 20 }), /<svg/)
})
