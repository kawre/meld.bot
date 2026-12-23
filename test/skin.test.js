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
  const editor = draw(AgentEditor, { status, accounts: [], onStatus() {}, onCreated() {}, onClose() {} })
  assert.equal(editor.match(/aria-label="Kształt \d/g).length, 3)
  assert.match(editor, /aria-label="Kształt 2" aria-pressed="true"/)
})

test('przypięty agent nie powtarza się w grupie i po odpięciu wraca na miejsce', async (t) => {
  const { from } = await load()
  const { Sidebar } = await from('components/Sidebar.tsx')
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  let pins = ['byte', 'luna']
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true, value: { getItem: (key) => key === 'meldbot.pinnedAgents' ? JSON.stringify(pins) : null },
  })
  t.after(() => {
    if (previous) Object.defineProperty(globalThis, 'localStorage', previous)
    else delete globalThis.localStorage
  })
  const panel = (open = true) => draw(Sidebar, {
    open, chats: [], latest: new Map(), agent: 'byte', busy: [], helping: [],
    layout: { main: ['atlas'], groups: [{ id: 'g1', name: 'Ekipa', agents: ['byte', 'luna'] }] },
  })
  const pinned = panel()
  assert.match(pinned, /data-agent="meldbot".*data-agent="byte"/)
  pins = ['byte', 'meldbot', 'luna']
  assert.match(panel(), /data-agent="byte".*data-agent="meldbot".*data-agent="luna"/)
  assert.equal(pinned.match(/data-agent="byte"/g).length, 1)
  assert.doesNotMatch(pinned, /pins-heading/)
  assert.match(pinned, /data-head="g1".*Przeciągnij tu agenta/)
  assert.match(panel(false), /data-head="g1".*data-agent="byte"/)
  pins = ['byte']
  const partial = panel()
  assert.match(partial, /data-head="g1".*data-agent="luna"/)
  assert.equal(partial.match(/data-agent="byte"/g).length, 1)
})

test('w pasku otwarta rozmowa jest oznaczona, a światło krąży tylko u tego, kto pracuje', async () => {
  const { from } = await load()
  const { Sidebar } = await from('components/Sidebar.tsx')
  for (const open of [true, false]) {
    const html = draw(Sidebar, {
      open, chats: [{ id: 'c1', agent: 'luna' }], latest: new Map(), agent: 'byte', busy: ['c1'], helping: [],
      layout: { main: ['byte', 'luna', 'atlas'], groups: [] },
    })
    const tag = (id) => html.match(new RegExp(`<button[^>]*data-agent="${id}"[^>]*>`))[0]
    assert.match(tag('byte'), /aria-current="true"/)
    assert.deepEqual(['meldbot', 'byte', 'luna', 'atlas'].filter((id) => tag(id).includes('data-working')), ['luna'])
    assert.equal(html.match(/class="mark"/g).length, 4)
  }
})

test('dymki mają stałą treść poza przyciskiem, a zamknięta karta nie przejmuje fokusu', async () => {
  const { from } = await load()
  const { Island } = await from('components/Island.tsx')
  const { ServerIsland } = await from('components/ServerIsland.tsx')
  const { Titlebar } = await from('components/Titlebar.tsx')
  const accounts = [{ provider: { id: 'claude', label: 'Claude' }, details: {} }]
  for (const [anchor, html] of [
    ['top-center', draw(Island, { agent: 'byte', status: null })],
    ['bottom-left', draw(ServerIsland, { name: 'Ten komputer', online: true })],
    ['top-right', draw(Titlebar, { accounts, narrow: false })],
  ]) {
    assert.ok(html.includes(`data-anchor="${anchor}"`))
    const id = html.match(/aria-controls="([^"]+)" aria-expanded="false"/)?.[1]
    assert.ok(id && html.includes(`class="island-content" id="${id}" inert`))
    assert.match(html, /class="island-trigger".*<\/button>.*class="island-content"/)
  }
})

test('pasek okna pokazuje tylko połączone subskrypcje, a przycisk panelu zostawia w czacie', async () => {
  const { from } = await load()
  const { Titlebar } = await from('components/Titlebar.tsx')
  const accounts = [
    { provider: { id: 'chatgpt', label: 'ChatGPT' }, details: { plan: 'Plus' } },
    { provider: { id: 'claude', label: 'Claude' }, details: null },
    { provider: { id: 'antigravity', label: 'Antigravity' }, details: {} },
  ]
  const bar = draw(Titlebar, { accounts, narrow: false })
  assert.match(bar, /ChatGPT · Plus · Połączono/)
  assert.match(bar, /Antigravity · Połączono/)
  assert.equal(bar.match(/class="island-trigger"/g).length, 1)
  assert.equal(bar.match(/class="subscription-card"/g).length, 1)
  assert.equal(bar.match(/aria-label="Odśwież limity · /g).length, 2)
  assert.doesNotMatch(bar, /Active/)
  assert.equal(bar.match(/class="quota-row"/g).length, 4)
  assert.doesNotMatch(bar, /Claude|Panel rozmowy/)
  assert.doesNotMatch(draw(Titlebar, { accounts, narrow: true }), /titlebar-account/)
})

test('pod polem wiadomości widać model i kontekst tylko dla bieżącego wyboru', async () => {
  const { from } = await load()
  const { ModelInfo } = await from('components/ModelInfo.tsx')
  const job = { provider: 'chatgpt', model: 'gpt-test' }
  const messages = [{ role: 'assistant', context: { ...job, used: 12345, limit: 200000 } }]
  const props = { job, accounts: [], messages }
  const info = draw(ModelInfo, props)
  assert.match(info, /gpt-test.*role="meter"/)
  assert.match(info, /Context<div class="context-meter">/)
  assert.match(info, /aria-valuemax="200000" aria-valuenow="12345"/)
  assert.match(info, /width:6\.1725%/)
  assert.doesNotMatch(draw(ModelInfo, { ...props, job: { ...job, model: 'other' } }), /aria-valuenow|width:6\.1725%/)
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
