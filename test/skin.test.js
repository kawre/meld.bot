// The agents' look is behind a port: the app knows only src/skin/contract.ts and the chosen skin.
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

/** Loads the real components; `skin` swaps the file that chooses the look. */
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

test('only the adapter knows the character library', () => {
  const outside = globSync('src/**/*.{ts,tsx,css}', { cwd: root })
    .map((file) => file.replaceAll('\\', '/'))
    .filter((file) => !file.startsWith('src/skin/bloub/') && file !== 'src/skin/index.ts')
  assert.ok(outside.includes('src/components/Agents.tsx'))
  assert.deepEqual(outside.filter((file) => /bloub/i.test(readFileSync(path.join(root, file), 'utf8'))), [])
  assert.doesNotMatch(readFileSync(path.join(root, 'src/skin/index.ts'), 'utf8'), /@meowsora/)
})

test('the whole app works with another look, without changes in components', async () => {
  const { from, libraries } = await load('test/letters.tsx')
  assert.deepEqual([...libraries].filter((name) => name.includes('bloub')), [])

  const { Avatar, Face } = await from('components/Agents.tsx')
  const { Welcome } = await from('components/Welcome.tsx')
  assert.match(draw(Avatar, { agent: 'meldbot', size: 20 }), /data-letters="flat".*#B49AFF.*>a</)
  assert.match(draw(Avatar, { agent: 'meldbot', size: 20, busy: true }), />…</)
  assert.match(draw(Face, { look: { ...look, shape: 'c' }, size: 20 }), />c</)
  assert.match(draw(Welcome), /data-letters="companion"/)
  const { Companion } = await from('components/Companion.tsx')
  assert.match(draw(Companion, { agent: 'meldbot', working: true }), /data-letters="companion".*>…</)
  const { LiveAvatar } = await from('components/LiveAvatar.tsx')
  assert.match(draw(LiveAvatar, { agent: 'meldbot', size: 20, busy: true }), />a<.*data-letters="working"/)
})

const talk = (id, more) => ({ id, title: `About ${id}`, icon: 'chat', color: 'slate', updatedAt: 1, messages: [], ...more })
const side = (Sidebar, props) => draw(Sidebar, {
  open: true, narrow: false, active: null, busy: [], onToggle() {}, onSearch() {}, onOpen() {}, onNew() {}, actionsOf: () => [], onEdit() {}, onArrange() {}, ...props,
})

test('the main chat stands above the threads, which keep the order of the user and not that of their last messages', async () => {
  const { from } = await load()
  const { Sidebar } = await from('components/Sidebar.tsx')
  const main = talk('m', { main: true, updatedAt: 1 })
  const chats = [
    talk('late', { place: 2, updatedAt: 9 }), main, talk('stocks', { place: 0, icon: 'chart', color: 'green', goal: 'Follow my companies.', updatedAt: 2 }), talk('trip', { place: 1, updatedAt: 5 }),
    talk('gone', { place: 3, archived: true }), talk('board', { workflow: 'w' }),
  ]
  for (const open of [true, false]) {
    const html = side(Sidebar, { open, chats, main })
    assert.deepEqual([...html.matchAll(/data-chat="([^"]+)"/g)].map(([, id]) => id), ['m', 'stocks', 'trip', 'late'])
    assert.equal(html.match(/class="thread-icon"/g).length, 3)
    assert.match(html, /data-chat="stocks"[\s\S]*?--tone:#55B96A/i)
    assert.doesNotMatch(html, /Today|Yesterday|Older/)
  }
  const wide = side(Sidebar, { chats, main })
  assert.match(wide, /Follow my companies\./)
  assert.match(wide, /aria-expanded="false"[^>]*>.*Archived.*<small>1</)
  assert.equal(wide.match(/<time>/g).length, 3)
  const alone = side(Sidebar, { chats: [main], main })
  assert.match(alone, /Threads are for matters you come back to/)
  assert.doesNotMatch(alone, /class="threads"/)
})

test('threads hang under one another in the sidebar, and a folded branch says how much it holds', async (t) => {
  const { from } = await load()
  const { Sidebar } = await from('components/Sidebar.tsx')
  const main = talk('m', { main: true })
  const deep = ['a', 'b', 'c', 'd', 'e', 'f', 'g'].map((id, place) => talk(id, { place, ...(place > 0 && { parent: String.fromCharCode(96 + place) }), ...(id === 'g' && { unread: true }) }))
  const chats = [main, ...deep, talk('other', { place: 9 })]
  const ids = (html) => [...html.matchAll(/data-chat="([^"]+)"/g)].map(([, id]) => id)
  const open = side(Sidebar, { chats, main })
  assert.deepEqual(ids(open), ['m', 'a', 'b', 'c', 'd', 'e', 'f', 'g', 'other'])
  assert.equal(open.match(/class="ui-press thread-fold"/g).length, 6, 'only threads with others under them fold')
  assert.deepEqual([...open.matchAll(/--deep:(\d)/g)].map(([, deep]) => Number(deep)), [0, 1, 2, 3, 4, 4, 4, 0])
  assert.match(open, /in: About f/)
  assert.doesNotMatch(open, /in: About d/)
  assert.doesNotMatch(open, /thread-add/)
  assert.equal(side(Sidebar, { chats, main, onNewUnder() {} }).match(/New thread under: /g).length, 8)

  const storage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: (key) => (key === 'meldbot.foldedThreads' ? '["b"]' : null), setItem() {} } })
  t.after(() => (storage ? Object.defineProperty(globalThis, 'localStorage', storage) : delete globalThis.localStorage))
  const closed = side(Sidebar, { chats, main, active: 'e' })
  assert.deepEqual(ids(closed), ['m', 'a', 'b', 'other'])
  assert.match(closed, /aria-label="Threads under: About b, New reply" aria-expanded="false"><small>5<\/small>/)
  assert.match(closed, /data-chat="b"[^>]*data-holds="true"/)
  assert.deepEqual(ids(side(Sidebar, { open: false, chats, main })), ['m', 'a', 'b', 'other'])

  const { ThreadPlace } = await from('components/ThreadPlace.tsx')
  const places = draw(ThreadPlace, { chat: deep[1], chats, onPick() {}, onClose() {} })
  assert.deepEqual([...places.matchAll(/ui-row-title">([^<]+)/g)].map(([, title]) => title), ['Meld Bot', 'About a', 'About other'])
  const { NewThread } = await from('components/Welcome.tsx')
  assert.match(draw(NewThread, { look: {}, others: [], under: deep[0], onTop() {}, onChange() {}, onCreate() {} }), /Under: About a[\s\S]*Put it on the first level/)
})

test('lists show the hour, the day or the date of the last message', async () => {
  const { from } = await load()
  const { when } = await from('lib/when.ts')
  const now = new Date(2026, 5, 17, 12).getTime()
  const at = (...day) => new Date(...day, 9, 5).getTime()
  const short = (...day) => when(at(...day), { now, short: true })
  assert.match(short(2026, 5, 17), /9:05/)
  assert.equal(short(2026, 5, 16), 'yesterday')
  assert.equal(short(2026, 5, 15), 'Mon')
  assert.equal(when(at(2026, 5, 15), { now }), 'Monday')
  assert.match(short(2026, 4, 3), /^(May 3|3 May)$/)
  assert.equal(short(2025, 4, 3), 'May 2025')
})

test('background work folds into a summary, and the device remembers it', async (t) => {
  const { from } = await load()
  const { Background } = await from('components/Background.tsx')
  const task = (id, more) => ({ id, chat: 'c', title: `Task ${id}`, program: 'T3 Code', waiting: false, ...more })
  const list = (tasks) => draw(Background, { workflows: [], runs: [], jobs: [], turns: {}, tasks, chat: 'c', onOpen() {} })
  const tasks = [task('1'), task('2', { waiting: true }), ...['3', '4', '5', '6'].map((id) => task(id))]
  const storage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  const saved = {}
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: (key) => saved[key] ?? null, setItem() {} } })
  t.after(() => (storage ? Object.defineProperty(globalThis, 'localStorage', storage) : delete globalThis.localStorage))

  assert.equal(list([]), '')
  const open = list(tasks)
  assert.match(open, /aria-expanded="true"/)
  assert.doesNotMatch(open, /<ul[^>]*hidden|In progress/)
  assert.match(open, /Task 1.*2 more/)

  saved['meldbot.backgroundFolded'] = 'true'
  const folded = list(tasks)
  const id = folded.match(/aria-expanded="false" aria-controls="([^"]+)"/)?.[1]
  assert.ok(id && folded.includes(`<ul id="${id}" hidden=""`))
  assert.match(folded, /Waits for you: 1.*In progress: 5/)
})

test('the open chat is marked in the sidebar, and the light runs only for whoever is working', async () => {
  const { from } = await load()
  const { Sidebar } = await from('components/Sidebar.tsx')
  const main = talk('m', { main: true })
  for (const open of [true, false]) {
    const html = side(Sidebar, { open, chats: [main, talk('a'), talk('b', { unread: true })], main, active: 'a', busy: ['b'] })
    const tag = (id) => html.match(new RegExp(`<button[^>]*data-chat="${id}"[^>]*>`))[0]
    assert.match(tag('a'), /aria-current="true"/)
    assert.match(tag('b'), /aria-label="About b, Working, New reply"/)
    assert.deepEqual(['m', 'a', 'b'].filter((id) => tag(id).includes('data-working')), ['b'])
    assert.equal(html.match(/class="mark"/g).length, 3)
  }
})

test('a new thread asks for its name, look and purpose, and offers a few to start with', async () => {
  const { from } = await load()
  const { NewThread } = await from('components/Welcome.tsx')
  const page = (look, more) => draw(NewThread, { look, others: [talk('a', { color: 'blue' })], onChange() {}, onCreate() {}, ...more })
  assert.match(page({}), /aria-label="Name of the thread"[\s\S]*aria-label="Purpose"[\s\S]*Stock market/)
  assert.match(page({}), /--tone:#2FB8A6/i, 'a colour nobody has yet')
  const named = page({ title: 'Trip to Rome' })
  assert.match(named, /Add to the list/)
  assert.doesNotMatch(named, /Stock market/)
  const quoted = page({}, { quote: 'The valve' })
  assert.doesNotMatch(quoted, /Stock market/)
  for (const html of [page({}), quoted]) assert.match(html, /placeholder="e\.g\. Travel"/)
})

test('islands keep fixed content outside the button, and a closed card does not take focus', async () => {
  const { from } = await load()
  const { Island } = await from('components/Island.tsx')
  const { ServerIsland } = await from('components/ServerIsland.tsx')
  const { Titlebar } = await from('components/Titlebar.tsx')
  const accounts = [{ provider: { id: 'claude', label: 'Claude' }, details: {} }]
  for (const [anchor, html] of [
    ['top-center', draw(Island, { status: null })],
    ['bottom-left', draw(ServerIsland, { servers: [], name: 'Ten komputer', online: true, update: false })],
    ['top-right', draw(Titlebar, { accounts, narrow: false })],
  ]) {
    assert.ok(html.includes(`data-anchor="${anchor}"`))
    const id = html.match(/aria-controls="([^"]+)" aria-expanded="false"/)?.[1]
    assert.ok(id && html.includes(`class="island-content" id="${id}" inert`))
    assert.match(html, /class="island-trigger".*<\/button>.*class="island-content"/)
  }
})

test('the server button says there is an update, not only with its border, and is quiet without a connection', async () => {
  const { from } = await load()
  const { ServerIsland } = await from('components/ServerIsland.tsx')
  const button = (online, update) => draw(ServerIsland, { servers: [], name: 'Home', online, update })
  assert.match(button(true, true), /has-update.*aria-label="Server and settings: connected\. Update available".*ui-row-title">Update available</)
  for (const html of [button(true, false), button(false, true)]) assert.doesNotMatch(html, /has-update|Update available/)
})

test('the window bar shows only connected subscriptions and leaves the panel button in the chat', async () => {
  const { from } = await load()
  const { Titlebar } = await from('components/Titlebar.tsx')
  const accounts = [
    { provider: { id: 'chatgpt', label: 'ChatGPT' }, details: { plan: 'Plus' } },
    { provider: { id: 'claude', label: 'Claude' }, details: null },
    { provider: { id: 'antigravity', label: 'Antigravity' }, details: {} },
  ]
  const bar = draw(Titlebar, { accounts, narrow: false })
  assert.match(bar, /ChatGPT · Plus · Connected/)
  assert.match(bar, /Antigravity · Connected/)
  assert.equal(bar.match(/class="island-trigger"/g).length, 1)
  assert.equal(bar.match(/class="subscription-card"/g).length, 1)
  assert.equal(bar.match(/aria-label="Refresh limits · /g).length, 2)
  assert.match(bar, /<\/div><div class="dynamic-island subscriptions"/)
  assert.doesNotMatch(bar, /Active/)
  assert.equal(bar.match(/class="quota-row"/g).length, 4)
  assert.equal(bar.match(/Quota remaining/g).length, 1)
  assert.doesNotMatch(bar, /Effort|aria-label="(?:Low|Medium|High)"/)
  assert.doesNotMatch(bar, /Claude|Chat panel/)
  assert.doesNotMatch(draw(Titlebar, { accounts, narrow: true }), /titlebar-account/)

  const chatsBar = draw(Titlebar, { accounts, narrow: false, view: 'chats', hasWorkflows: true, hasConnections: true, onSidebar() {} })
  const labels = (html) => [...html.matchAll(/aria-label="([^"]+)"/g)].map(([, label]) => label)
  assert.deepEqual(labels(chatsBar).slice(0, 7), ['Chats panel', 'Views', 'Chats', 'Workflows', 'Connections', 'Back', 'Forward'])
  assert.match(chatsBar, /aria-label="Chats"[^>]*aria-pressed="true"/)
  assert.match(chatsBar, /aria-label="Workflows"[^>]*aria-pressed="false"/)
  assert.match(chatsBar, /aria-label="Connections"[^>]*aria-pressed="false"/)
  assert.doesNotMatch(chatsBar, /aria-label="Chats panel"[^>]*disabled/)

  for (const [view, label] of [['workflows', 'Workflows'], ['connections', 'Connections']]) {
    const html = draw(Titlebar, { accounts, narrow: false, view, hasWorkflows: true, hasConnections: true, onSidebar() {} })
    assert.deepEqual(labels(html).slice(0, 7), ['Chats panel', 'Views', 'Chats', 'Workflows', 'Connections', 'Back', 'Forward'])
    assert.match(html, new RegExp(`aria-label="${label}"[^>]*aria-pressed="true"`))
    assert.match(html, /aria-label="Chats panel"[^>]*disabled/)
  }
})

test('workflows landing page lists workflows with a new button, and connections has its own pane', async () => {
  const { from } = await load()
  const { Home } = await from('components/workflow/Home.tsx')
  const { Connections } = await from('components/Connections.tsx')
  const home = draw(Home, {
    narrow: false,
    workflows: [{ id: 'w1', name: 'Morning brief', steps: [{ id: 'start', kind: 'start', title: 'Start', text: '', x: 0, y: 0 }, { id: 'a', kind: 'agent', title: 'Read', text: '', agent: 'meldbot', x: 100, y: 0 }], links: [], rev: 1, chat: 'flow-w1', updatedAt: 1 }, ...[['w2', 'Older', 2], ['w3', 'Newer', 3]].map(([id, name, updatedAt]) => ({ id, name, steps: [], links: [], rev: 1, chat: `flow-${id}`, updatedAt }))],
    runs: [{ id: 'r', workflow: 'w1', by: 'user', state: 'working', input: '', startedAt: 1, steps: { start: { state: 'done' }, a: { state: 'working' } } }],
    schedules: [{ kind: 'workflow', id: 'w1', on: true, every: 'day', time: '08:00', days: [1], zone: 'UTC', input: '', next: Date.now() + 1e9, by: 'meldbot' }],
    status: { workflows: true, safe: true },
    asks: [],
    onAnswer() {},
    onOpen() {},
    onCreate() {},
    onRemove() {},
  })
  assert.match(home, /<h1>Workflows<\/h1>/)
  assert.match(home, /Morning brief/)
  assert.match(home, /Running now<\/h2>[\s\S]*1 of 2[\s\S]*Scheduled<\/h2>[\s\S]*Mon, 08:00 · Next run: /)
  assert.match(home, /All workflows<\/h2>[\s\S]*Newer[\s\S]*Older[\s\S]*Morning brief/)
  assert.match(home, /New workflow/)
  assert.doesNotMatch(home, /composer/)

  const empty = draw(Home, {
    narrow: false, workflows: [], runs: [], schedules: [], status: { workflows: true, safe: true }, asks: [],
    onAnswer() {}, onOpen() {}, onCreate() {}, onRemove() {},
  })
  assert.match(empty, /No workflows yet/)
  assert.match(empty, /New workflow/)

  const connections = draw(Connections, { narrow: false, status: { editable: true, apps: 'here' }, online: true })
  assert.match(connections, /<h1>Connections<\/h1>/)
})

test('the key to connected apps shows only in the server settings', async () => {
  const { from } = await load()
  const { Connections } = await from('components/Connections.tsx')
  const { AppsSettings } = await from('components/AppsSettings.tsx')
  const { knownApps } = await from('lib/useApps.ts')
  const page = (apps = 'here') => draw(Connections, { narrow: false, status: { editable: true, apps }, online: true, onSetup() {} })
  const settings = () => draw(AppsSettings, { place: 'here', online: true, open: true })
  const keyed = /type="password"|Key to Composio|Change key|Remove key|Save key|Get a key|get to the key/
  const app = { id: 'gmail', name: 'Gmail', label: '', agents: [], state: 'on' }

  knownApps().show({ state: 'on', key: true, apps: [app], log: [] })
  assert.doesNotMatch(page(), keyed)
  assert.match(page(), /<strong>Gmail<\/strong>.*Search other apps.*Notion/)
  assert.doesNotMatch(page(), /one-time setup/)
  assert.match(settings(), /get to the key.*<strong>Gmail<\/strong>.*Key to Composio: saved.*Change key.*Remove key/)

  knownApps().show({ state: 'on', key: false, apps: [], log: [] })
  assert.doesNotMatch(page(), keyed)
  assert.match(page(), /needs a one-time setup\..*<button[^>]*>.*Set up</)
  assert.match(settings(), /Get a key at Composio.*type="password".*Save key/)
  assert.doesNotMatch(settings(), /one-time setup|Set up</)

  knownApps().show({ state: 'sealed', key: false, apps: [], log: [] })
  assert.doesNotMatch(page(), /saved key/)
  assert.doesNotMatch(page(), keyed)
  assert.match(page(), /has to be set up again\..*Set up again</)
  assert.match(settings(), /The saved key cannot be opened.*type="password"/)
  assert.match(page('off'), /This server has no safe place/)
  assert.doesNotMatch(page('off'), /Set up/)
})

test('an app without a logo has a letter on a steady color, hidden from screen readers', async () => {
  const { from } = await load()
  const { AppIcon } = await from('components/AppIcon.tsx')
  const tile = draw(AppIcon, { id: 'todoist', name: ' todoist' })
  assert.match(tile, /^<i class="app-icon" style="--app-color:#[0-9A-F]{6}" aria-hidden="true">T<\/i>$/)
  assert.equal(tile, draw(AppIcon, { id: 'todoist', name: 'Todoist' }))
  assert.match(draw(AppIcon, { id: 'élan', name: '' }), />É</)
})

test('below the message field the model and context show only for the current choice', async () => {
  const { from } = await load()
  const { ModelInfo } = await from('components/ModelInfo.tsx')
  const job = { provider: 'chatgpt', model: 'gpt-test' }
  const messages = [{ role: 'assistant', context: { ...job, used: 12345, limit: 200000 } }]
  const props = { job, accounts: [], messages }
  const info = draw(ModelInfo, props)
  assert.doesNotMatch(info, /To the chat summary/)
  assert.doesNotMatch(info, /summary-ring/)
  const waiting = draw(ModelInfo, { ...props, filled: 45 })
  assert.match(waiting, /aria-label="Context after the last reply:[^"]+ · To the chat summary: 45%"/)
  assert.match(waiting, /class="summary-ring" title="To the chat summary: 45% · At 100%[^"]+" style="--filled:45%"><\/span>/)
  assert.doesNotMatch(waiting, />[^<]*(chat summary|45%)[^<]*</)
  assert.match(info, /gpt-test.*role="meter"/)
  assert.match(info, /Context<div class="context-meter"/)
  assert.match(info, /aria-valuemax="200000" aria-valuenow="12345"/)
  assert.match(info, /width:6\.1725%/)
  assert.doesNotMatch(draw(ModelInfo, { ...props, job: { ...job, model: 'other' } }), /aria-valuenow|width:6\.1725%/)
})

test('the context window dialog renders growth chart, breakdown, compaction, and empty state', async () => {
  const { from } = await load()
  const { ContextSheet } = await from('components/ContextSheet.tsx')
  const { analyzeContext } = await from('lib/context.ts')
  const job = { provider: 'claude', model: 'sonnet' }
  const emptyHtml = draw(ContextSheet, { report: analyzeContext({ messages: [], job }), onClose() {} })
  assert.match(emptyHtml, /Context growth will appear here after the first reply/)

  const messages = [
    { id: 'u1', role: 'user', text: 'Analyze report', files: [{ name: 'q3.pdf', kind: 'pdf', data: 'p1', pages: 10 }, { name: 'a.png', kind: 'image', data: 'data:image/png;base64,AAA' }, { name: 'x.txt', kind: 'text', data: 'abc' }] },
    { id: 'd1', role: 'assistant', text: '', deeds: [{ id: 'k1', agent: 'byte', kind: 'command', detail: 'run', state: 'done', at: 1 }] },
    { id: 'a1', role: 'assistant', text: 'Done 1', context: { provider: 'claude', model: 'sonnet', used: 90000, limit: 200000, exact: 'claude-sonnet-4-6', parts: { instructions: 2000, history: 8000, attachments: 16000, tools: 4000 } }, spent: { calls: 2, input: 1000, saved: 20000, reused: 40000, output: 1500 } },
    { id: 'u2', role: 'user', text: 'Next step' },
    { id: 'a2', role: 'assistant', text: 'Done 2', context: { provider: 'claude', model: 'sonnet', used: 42000, limit: 200000, exact: 'claude-sonnet-4-6', compacted: 6, parts: { instructions: 2000, summary: 3000, history: 6000, attachments: 0, tools: 2000 } }, spent: { calls: 1, input: 500, saved: 8000, reused: 28000, output: 900 } },
  ]
  const html = draw(ContextSheet, { report: analyzeContext({ messages, job: { provider: 'claude', model: 'opus' } }), onClose() {} })
  assert.match(html, /Context growth/)
  assert.match(html, /What uses space/)
  assert.match(html, /Compacted summary/)
  assert.match(html, /Instructions &amp; skills/)
  assert.match(html, /Conversation history/)
  assert.match(html, /Tools &amp; overhead/)
  assert.match(html, /Model usage/)
  assert.match(html, /By turn/)
  assert.match(html, /role="slider"[^>]+aria-valuemax="2" aria-valuenow="2"/)
  assert.match(html, /Reported by model/)
  assert.match(html, /Estimated split/)
  assert.match(html, /6 older messages summarized/)
  assert.match(html, /data-kind="summary"/)
  assert.match(html, /Compactions<!-- --> \(<!-- -->1<!-- -->\)|Compactions \(1\)/)
  assert.match(html, /Last data is from sonnet 4.6; current model is opus/)
  assert.match(html, /<th scope="col">Turn 2<.*<th scope="col">Whole chat</)
  assert.match(html, /Cache share<.*<td>77%<.*<td>70%</)
  assert.match(html, /Model calls<.*<td>1<.*<td>3</)

  const estHtml = draw(ContextSheet, {
    report: analyzeContext({ messages: [{ id: 'u1', role: 'user', text: 'Hi' }, { id: 'a1', role: 'assistant', text: 'Hello' }], job }),
    onClose() {},
  })
  assert.match(estHtml, /Estimated/)
  assert.doesNotMatch(estHtml, /Reported by model|role="slider"|Model usage/)
})

test('context history distinguishes a model switch, an inferred drop and an estimated turn without usage', async () => {
  const { from } = await load()
  const { ContextSheet } = await from('components/ContextSheet.tsx')
  const { analyzeContext } = await from('lib/context.ts')
  const job = { provider: 'claude', model: 'opus' }
  const messages = [
    { id: 'one', role: 'assistant', text: 'First', context: { ...job, model: 'sonnet', used: 90000, limit: 200000 }, spent: { calls: 1, input: 100, saved: 0, reused: 300, output: 10 } },
    { id: 'two', role: 'assistant', text: 'Second', context: { ...job, used: 18000, limit: 100000 } },
    { id: 'three', role: 'assistant', text: 'Third' },
  ]
  const html = draw(ContextSheet, { report: analyzeContext({ messages, job }), onClose() {} })
  assert.match(html, /Switched to opus/)
  assert.match(html, /Context reduced/)
  assert.doesNotMatch(html, /Compacted/)
  assert.match(html, /stroke-dasharray="4 5"/)
  assert.match(html, /aria-valuetext="Turn 3 · Estimated/)
  assert.match(html, /<th scope="col">Whole chat</)
  assert.doesNotMatch(html, /<th scope="col">Turn 3</)
  assert.match(html, /Cache share<.*<td>75%</)
})

test('a long context chart labels both ends without printing a number for every turn', async () => {
  const { from } = await load()
  const { ContextSheet } = await from('components/ContextSheet.tsx')
  const { analyzeContext } = await from('lib/context.ts')
  const job = { provider: 'claude', model: 'sonnet' }
  const messages = Array.from({ length: 1000 }, (_, i) => ({
    id: String(i), role: 'assistant', text: 'Reply', context: { ...job, used: 1000 + i * 50, limit: 200000 },
  }))
  const html = draw(ContextSheet, { report: analyzeContext({ messages, job }), onClose() {} })
  const labels = [...html.matchAll(/<text [^>]*text-anchor="middle">(\d+)<\/text>/g)].map(match => Number(match[1]))
  assert.equal(labels[0], 1)
  assert.equal(labels.at(-1), 1000)
  assert.ok(labels.length > 2 && labels.length < 12)
  assert.match(html, /To limit/)
  assert.match(html, /Zoom in/)
  assert.match(html, /aria-label="Go to turn"/)
  assert.match(html, /991–1000/)
  assert.equal(html.match(/class="ui-press context-turn"/g).length, 10)
  assert.match(html, /aria-pressed="true"><small>1000<\/small>/)
})

test('the model name gets the version that wrote the last reply', async () => {
  const { from } = await load()
  const { ModelInfo } = await from('components/ModelInfo.tsx')
  const job = { provider: 'claude', model: 'sonnet' }
  const accounts = [{ provider: { id: 'claude' }, details: { fields: { model: { value: 'sonnet', options: [{ value: 'sonnet', name: 'Claude Sonnet' }] } } } }]
  const shown = (exact, now = job) => draw(ModelInfo, { job: now, accounts, messages: [{ role: 'assistant', context: { ...job, used: 1, limit: 10, exact } }] })
  assert.match(shown('claude-sonnet-5-6'), />Claude Sonnet 5\.6</)
  assert.match(shown('claude-sonnet-4-5-20250929'), />Claude Sonnet 4\.5</)
  assert.match(shown('claude-sonnet-4-20250514'), />Claude Sonnet 4</)
  assert.match(shown(undefined), />Claude Sonnet</)
  assert.match(shown('claude-sonnet-5-6', { ...job, model: 'opus' }), />opus</)
})

test('the effort level shows between the model name and the context', async () => {
  const { from } = await load()
  const { ModelInfo } = await from('components/ModelInfo.tsx')
  const effort = { name: 'effort', label: 'Effort', type: 'select', options: ['low', 'medium', 'high'], filled: true, value: 'medium' }
  const status = { editable: true, rev: 1, providers: [{ id: 'chatgpt', label: 'ChatGPT', fields: [effort] }, { id: 'other', label: 'Other', fields: [] }] }
  const job = { provider: 'chatgpt', model: 'gpt-test' }
  const props = { job, accounts: [], status, onStatus() {} }
  assert.match(draw(ModelInfo, props), /gpt-test<\/span><div class="effort-picker"><button[^>]*aria-label="Effort · ChatGPT: Medium".*Medium.*Context/)
  assert.match(draw(ModelInfo, { ...props, think: true }), /Effort · ChatGPT: High/)
  assert.match(draw(ModelInfo, { ...props, job: { ...job, think: true } }), /Effort · ChatGPT: High/)
  assert.doesNotMatch(draw(ModelInfo, { ...props, job: { ...job, provider: 'other' } }), /effort/)
  const fixed = draw(ModelInfo, { ...props, status: { ...status, editable: false } })
  assert.match(fixed, /class="effort-name"[^>]*>Medium</)
  assert.doesNotMatch(fixed, /effort-picker|aria-label="Effort/)
})

test('saved sidebar width is applied without transition when reopening the chats', async () => {
  const { from } = await load()
  const { applySidebarWidth, readSavedWidth } = await from('components/PanelResize.tsx')
  const original = globalThis.localStorage
  const store = new Map()
  globalThis.localStorage = { getItem: (key) => store.get(key) ?? null }
  try {
    assert.equal(readSavedWidth('left'), 280)
    store.set('meldbot.sidebarWidth', 'not-json')
    assert.equal(readSavedWidth('left'), 280)
    store.set('meldbot.sidebarWidth', JSON.stringify(null))
    assert.equal(readSavedWidth('left'), 280)
    store.set('meldbot.sidebarWidth', JSON.stringify(100))
    assert.equal(readSavedWidth('left'), 224)
    store.set('meldbot.sidebarWidth', JSON.stringify(900))
    assert.equal(readSavedWidth('left'), 480)
    store.set('meldbot.sidebarWidth', JSON.stringify(360))
    assert.equal(readSavedWidth('left'), 360)

    const props = new Map()
    const fakeEl = {
      style: {
        getPropertyValue: (name) => props.get(name) ?? '',
        setProperty: (name, value) => props.set(name, value),
      },
    }
    applySidebarWidth(null)
    applySidebarWidth(fakeEl)
    assert.equal(props.get('--sidebar-width'), '360px')
    store.set('meldbot.sidebarWidth', JSON.stringify(250))
    applySidebarWidth(fakeEl)
    assert.equal(props.get('--sidebar-width'), '360px')
  } finally {
    if (original === undefined) delete globalThis.localStorage
    else globalThis.localStorage = original
  }

  const css = readFileSync(path.join(root, 'src/styles.css'), 'utf8')
  assert.doesNotMatch(css, /\[data-sidebar='true'\]\s+\.(?:sidebar|titlebar-left|scrim)\s*\{[^}]*transition:/)
  assert.match(css, /\[data-sidebar-anim\]\s+\.titlebar-left\s*\{[^}]*transition:\s*min-width/)
  assert.match(css, /\[data-sidebar-anim\]\s+\.sidebar\s*\{[^}]*transition:\s*width/)
  assert.match(css, /\[data-sidebar-anim\]\s+\.sidebar\s*\{[^}]*transition:\s*transform/)
  assert.match(css, /\[data-sidebar-anim\]\s+\.scrim\s*\{[^}]*transition:\s*opacity/)
})

test('a long suggestion appears beside the empty textarea without becoming its placeholder', async () => {
  const { from } = await load()
  const { Composer } = await from('components/Composer.tsx')
  const suggestion = 'W'.repeat(120)
  const props = { suggestion, input: { current: null }, insertRef: { current: null } }
  const html = draw(Composer, props)
  assert.match(html, /<textarea[^>]*placeholder=""[^>]*><\/textarea><div class="composer-suggestion"><div><span[^>]*>W{120}<\/span>/)
  assert.match(html, /<button[^>]*type="button"[^>]*title="Tab · W{120}"[^>]*><kbd>Tab<\/kbd><\/button>/)
  assert.doesNotMatch(html, /type="submit"/)
  assert.doesNotMatch(draw(Composer, { ...props, busy: true }), /W{120}/)
})

test('touch composers offer the suggestion and a Use button before the microphone', async (t) => {
  const match = globalThis.matchMedia
  t.after(() => { globalThis.matchMedia = match })
  globalThis.matchMedia = query => ({ matches: query === '(pointer: coarse)', addEventListener() {}, removeEventListener() {} })
  const { from } = await load()
  const { Composer } = await from('components/Composer.tsx')
  const html = draw(Composer, { suggestion: 'Show prices', dictation: true, input: { current: null }, insertRef: { current: null } })
  assert.match(html, /<button[^>]*suggestion-touch[^>]*>Show prices<\/button>/)
  assert.match(html, /<span>Use<\/span><\/button><button[^>]*dictation-toggle/)
  assert.doesNotMatch(html, /<kbd>|type="submit"/)
})

test('suggestion wraps before a word or at a whole grapheme for unbroken text', async () => {
  const { from } = await load()
  const { suggestionBreak } = await from('components/Composer.tsx')
  const measure = value => value.length
  assert.equal(suggestionBreak('Show more', 9, measure), 0)
  assert.equal(suggestionBreak('Show more', 8, measure), 4)
  assert.equal(suggestionBreak('Show more', 4, measure), 4)
  assert.equal(suggestionBreak('ab👩‍💻cd', 5, measure), 2)
})

test('composer stacks input above actions when text or placeholder overflows inline width', async () => {
  const { from } = await load()
  const { shouldStackComposer } = await from('components/Composer.tsx')
  const measure = (value) => value.length * 8

  assert.equal(shouldStackComposer('hi', 'Write…', 100, measure), false)
  assert.equal(shouldStackComposer('a'.repeat(12), 'Write…', 96, measure), false)
  assert.equal(shouldStackComposer('a'.repeat(13), 'Write…', 96, measure), true)
  assert.equal(shouldStackComposer('line 1\nline 2', '', 400, measure), true)
  assert.equal(shouldStackComposer('', 'Connect the weather output to Result', 120, measure), true)
  assert.equal(shouldStackComposer('', 'Connect the weather output to Result', 400, measure), false)
  assert.equal(shouldStackComposer('', 'Short', 120, measure), false)
  assert.equal(shouldStackComposer('x', '', 0, measure), true)
  assert.equal(shouldStackComposer('', '', 0, measure), false)

  const css = readFileSync(path.join(root, 'src/styles.css'), 'utf8')
  assert.match(css, /\.composer\[data-stacked='true'\]\s+\.composer-text\s*\{[^}]*order:\s*-1;[^}]*flex:\s*0 0 100%;/)
})

test('repeating a feeling restarts the gesture while the dots keep working', async () => {
  const { from } = await load()
  const { Drops } = await from('skin/bloub/Drops.tsx')
  const dots = (at) => Drops({ color: look.color, feeling: { kind: 'surprised', at } })
  const first = dots(1)
  const repeat = dots(2)
  assert.equal(repeat.props['data-working'], true)
  assert.equal(repeat.props['data-feeling'], 'surprised')
  assert.equal(first.props.children.key, dots(1).props.children.key)
  assert.notEqual(first.props.children.key, repeat.props.children.key)
})

test('saved agents keep their look, and an unknown shape does not break the character', async () => {
  const { from } = await load()
  const { Face } = await from('components/Agents.tsx')
  const { skin } = await from('skin/index.ts')
  const shape = (name) => draw(Face, { look: { ...look, shape: name }, size: 20 }).match(/ d="([^"]+)"/)[1]
  // These names are already in users' settings.
  const saved = ['circle', 'pebble', 'squircle', 'capsule', 'triangle', 'hexagon', 'cloud', 'droplet', 'square', 'diamond', 'pentagon', 'ghost', 'jellyfish', 'octopus']
  assert.deepEqual(skin.shapes, saved)
  assert.equal(new Set(saved.map(shape)).size, saved.length)
  assert.equal(shape('unknown'), shape('circle'))
  assert.match(draw(Face, { look: { shape: 'x', color: 'x', expression: 'x' }, size: 20 }), /<svg/)
})

test('only the main companion animates the fur, with a still drawing before WebGL is ready', async () => {
  const { from } = await load()
  const { Avatar } = await from('components/Agents.tsx')
  const { Companion } = await from('components/Companion.tsx')
  const portrait = draw(Avatar, { size: 26 })
  assert.match(portrait, /ghost-body\.webp.*ghost-shade\.webp/)
  assert.doesNotMatch(portrait, /<canvas/)
  assert.doesNotMatch(draw(Avatar, { agent: 'editor', size: 26 }), /\.webp/)
  const working = draw(Companion, { agent: 'meldbot', working: true })
  assert.match(working, /<canvas/)
  assert.match(working, /class="bloub-drops"/)
  assert.doesNotMatch(draw(Companion, { agent: 'editor', working: true }), /<canvas/)
})

test('every style draws all shapes in the chosen color and keeps its own rendering', async () => {
  const { from } = await load()
  const { bloub } = await from('skin/bloub/index.tsx')
  assert.deepEqual(bloub.styles.map(({ id }) => id), ['plush', 'jelly', 'flat'])
  for (const style of bloub.styles.map(({ id }) => id)) {
    for (const shape of bloub.shapes) {
      const html = draw(bloub.Figure, { look: { style, shape, color: '#58DFBD' }, variant: 'flat', activity: 'idle', size: 48 })
      assert.match(html, /fill="#58DFBD"/i)
      assert.equal(html.includes(`${shape}-body.webp`), style === 'plush', `${style} ${shape}`)
    }
  }
  for (const variant of ['flat', 'companion']) {
    const props = { look: { ...look, style: 'jelly' }, variant, activity: 'idle', size: 48 }
    assert.doesNotMatch(draw(bloub.Figure, { ...props, look: { ...look, style: 'flat' } }), /tint-|rim-|light-|cut-/)
    const pair = renderToStaticMarkup(h('div', null, h(bloub.Figure, props), h(bloub.Figure, props)))
    assert.doesNotMatch(pair, /radialGradient/)
    const ids = [...pair.matchAll(/id="((?:tint|rim|light|cut)-[^"]+)"/g)].map((match) => match[1])
    assert.equal(new Set(ids).size, 8)
    for (const id of ids) assert.ok(pair.includes(`url(#${id})`))
  }
})

test('full shapes do not look larger than the cloud next to them', async () => {
  const { from } = await load()
  const { fits } = await from('skin/bloub/values.ts')
  const { SHAPES, BODY_RADIUS, HALF_VIEWBOX } = await import('@meowsora/bloub')
  const side = (name) => {
    const { radii } = SHAPES.find(({ id }) => id === name)
    const wedge = Math.sin(2 * Math.PI / radii.length) / 2
    const area = radii.reduce((sum, r, i) => sum + r * radii[(i + 1) % radii.length] * wedge, 0)
    return Math.sqrt(area) * fits.get(name).scale * BODY_RADIUS / (2 * HALF_VIEWBOX)
  }
  for (const { id } of SHAPES) assert.ok(side(id) <= side('cloud') * 1.1, `${id} looks too large`)
  assert.ok(side('squircle') > side('cloud'))
})

test('a report has separate scrollable blocks but one message and one set of actions', async () => {
  const { from } = await load()
  const { Thread, Prose } = await from('components/Thread.tsx')
  const table = '| Plan | Cost |\n| --- | ---: |\n| [Basic][plan] | $10 |'
  const text = ['## Plans', 'Compare these.', table, 'Pick **Basic**.', '[plan]: https://example.com'].join('\n\n')
  const message = { id: 'report', at: Date.now(), role: 'assistant', text, reactions: { user: '👍' } }
  const html = draw(Thread, { chat: { id: 'c', messages: [message] }, react() {}, onRetry() {} })
  const parts = (markup) => [...markup.matchAll(/data-part="(\w+)"/g)].map((match) => match[1])
  assert.deepEqual(parts(html), ['prose', 'table', 'prose'])
  assert.match(html, /Compare these\..*class="table" tabindex="0"><table>.*href="https:\/\/example.com".*Pick <strong>Basic<\/strong>/s)
  for (const token of ['id="message-report"', 'class="stamp"', 'class="reactions"', 'class="companion"', 'aria-label="Copy"', 'aria-label="React"']) {
    assert.equal(html.split(token).length - 1, 1, token)
  }

  const reply = (text) => draw(Prose, { text, bubbles: true })
  const code = '```md\n' + table + '\n```'
  const adjacent = reply([table, code, code, 'See #1'].join('\n\n'))
  assert.deepEqual(parts(adjacent), ['table', 'code', 'code', 'prose'])
  assert.equal(adjacent.match(/<pre tabindex="0">/g).length, 2)
  assert.equal(adjacent.match(/<table>/g).length, 1)
  const nested = reply(['A | B', '> ' + table.replaceAll('\n', '\n> '), '- Sample\n\n      long code'].join('\n\n'))
  assert.deepEqual(parts(nested), ['prose'])
  assert.match(nested, /<blockquote>.*<table>.*<\/blockquote>.*<li>.*<pre .*<\/li>/s)
  assert.deepEqual(parts(draw(Prose, { text })), [])
})

test('a chat names each day once, also above a notice, and every message keeps its own time', async () => {
  const { from } = await load()
  const { Thread } = await from('components/Thread.tsx')
  const day = new Date().setHours(12, 0, 0, 0)
  const yesterday = new Date(day).setDate(new Date(day).getDate() - 1)
  const messages = [
    { id: 'q', role: 'user', text: 'Hi', at: yesterday },
    { id: 'a', role: 'assistant', text: 'Hello', at: yesterday + 7200e3 },
    { id: 'n', role: 'user', by: 'thread', text: 'Trip', at: day },
    { id: 'b', role: 'assistant', text: 'All done', at: day + 60e3 },
  ]
  const html = draw(Thread, { chat: { id: 'c', messages }, react() {}, onRetry() {} })
  assert.deepEqual([...html.matchAll(/class="stamp"[^>]*>([^<]+)</g)].map(([, name]) => name), ['Yesterday', 'Today'])
  assert.match(html, /class="stamp"[^>]*>Today<\/time><p id="message-n"/)
  assert.equal(html.match(/class="sent"/g).length, 3)
})

test('a thread has a way back, its own name and optional purpose, and keeps the source passage', async () => {
  const { from } = await load()
  const { Origin } = await from('components/Origin.tsx')
  const { Island } = await from('components/Island.tsx')
  const chat = talk('trip', { icon: 'travel', color: 'green', goal: 'Visit Rome.', messages: [{ text: 'Hi' }] })
  const props = { chat, onEdit() {}, onMain() {} }
  const header = draw(Island, { title: chat.title, look: chat, status: null, onMain() {} })
  assert.match(header, /class="island-trigger".*About trip.*class="island-content".*Visit Rome\..*Main chat/)
  assert.doesNotMatch(header, /Side thread/)
  const withoutGoal = draw(Island, { title: 'Travel', look: talk('work'), status: null })
  assert.match(withoutGoal, /class="island-trigger".*>Travel</)
  assert.doesNotMatch(withoutGoal, /island-goal|Main chat/)
  assert.equal(draw(Origin, props), '')
  assert.match(draw(Origin, { chat: { ...chat, messages: [] } }), /Visit Rome\./)
  assert.match(draw(Origin, { chat: { ...chat, origin: { text: 'By train' } } }), /By train/)
  assert.match(draw(Origin, { chat: talk('work') }), /Say what this thread is for/)
})

test('the avatar follows the saved look in lists and in chat, and a new color keeps the fur', async () => {
  const { from } = await load()
  const { syncAgents } = await from('lib/agents.ts')
  const { Avatar } = await from('components/Agents.tsx')
  const { Companion } = await from('components/Companion.tsx')
  const { BotSettings } = await from('components/BotSettings.tsx')
  const appearance = { style: 'plush', shape: 'cloud', color: '#58DFBD', rev: 1 }
  const status = { editable: true, appearance, former: { byte: 'Byte' }, providers: [], agents: { meldbot: { model: '', provider: 'a' } } }
  syncAgents(status)
  const avatar = () => draw(Avatar, { size: 32 })
  assert.match(avatar(), /#58DFBD.*cloud-shade\.webp/i)
  assert.match(draw(Companion, { agent: 'meldbot', working: false }), /#58DFBD/i)
  assert.doesNotMatch(draw(Avatar, { agent: 'byte', size: 32 }), /#58DFBD/i)
  const settings = draw(BotSettings, { status, online: true, page: 'appearance', accounts: [] })
  assert.match(settings, /Appearance.*aria-pressed="true">.*Fur<.*aria-pressed="false">.*Glass<.*Smooth<.*Color 3" aria-pressed="true".*Shape 7" aria-pressed="true".*Restore default/s)
  const older = { shape: 'cloud', color: '#58DFBD', rev: 1 }
  assert.doesNotMatch(draw(BotSettings, { status: { ...status, appearance: older }, online: true, page: 'appearance', accounts: [] }), /Glass</)
  syncAgents({ ...status, appearance: { ...appearance, style: 'jelly', rev: 2 } })
  assert.doesNotMatch(avatar(), /\.webp/)
  syncAgents({ ...status, appearance: older })
  assert.match(avatar(), /cloud-shade\.webp/)
})
