// Scena dla scenariuszy: prawdziwe adaptery, rdzeń, baza, API i stan czatu na urządzeniu; atrapą jest tylko program z kontem.
import assert from 'node:assert/strict'
import { mkdtempSync } from 'node:fs'
import { rm } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { createAsks } from '../../core/asks.js'
import { createChat } from '../../core/chat.js'
import { createHub } from '../../core/hub.js'
import { createAntigravity } from '../../providers/antigravity.js'
import { createChatGPT } from '../../providers/chatgpt.js'
import { createClaude } from '../../providers/claude.js'
import { createGrok } from '../../providers/grok.js'
import { createApi } from '../../server/api.js'
import { openStore } from '../../server/store.js'
import { command } from '../../src/lib/api.ts'
import { openMirror } from '../../src/lib/mirror.ts'

/**
 * Znana problematyczna sesja. Nowa to nowy plik w tym folderze z takim obiektem jako `export default`.
 * @typedef {object} Scenario
 * @property {string} name
 * @property {string} seen gdzie i kiedy to się wydarzyło albo przed czym chroni
 * @property {string} [agent] z kim rozmawia użytkownik; domyślnie Byte
 * @property {Record<string, Function>} accounts konto → zachowanie programu. Funkcja działa w osobnym procesie,
 *   więc nie widzi niczego spoza siebie. Dostaje `(event, io)`: `event.type` to `prompt`, `steer`, `cancel` albo `permission`.
 *   Dla `grok` to zwykły `fetch`. Pierwsze konto jest domyślne.
 * @property {Record<string, string>} [team] agent → konto
 * @property {(tool: object, signal: AbortSignal) => Promise<'once' | 'all' | false>} [permission] okno z pytaniem o zgodę
 * @property {(app: ReturnType<typeof openStage>) => Promise<void>} play co robi użytkownik i co ma zobaczyć
 */

/** Kod funkcji do wklejenia; metoda obiektu sama nie jest wyrażeniem. */
const asExpression = (play) =>
  /^(async\s*)?(\(|\w+\s*=>)/.test(play) ? String(play) : `Object.values({ ${play} })[0]`

/** Wspólny początek programu: wczytuje linie i kolejkuje zdarzenia. */
const PROGRAM = (play, main) => `
const play = ${asExpression(play)}
const state = {}
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const print = (m) => process.stdout.write((typeof m === 'string' ? m : JSON.stringify(m)) + '\\n')
const die = () => process.exit(1)
const lines = require('node:readline').createInterface({ input: process.stdin })
${main}`

const codex = (play) => PROGRAM(play, `
let turn = 0
const say = (text, phase = null) => print({ method: 'item/completed', params: { threadId: state.thread, item: { type: 'agentMessage', text, phase } } })
const search = () => print({ method: 'item/completed', params: { threadId: state.thread, item: { type: 'webSearch' } } })
const heard = (id) => print({ method: 'item/completed', params: { threadId: state.thread, item: { type: 'userMessage', clientId: id } } })
const end = (status = 'completed', error = null) => print({ method: 'turn/completed', params: { threadId: state.thread, turn: { status, error } } })
lines.on('line', (line) => {
  const { id, method, params, result } = JSON.parse(line)
  const ok = (result = {}) => print({ id, result })
  const no = (message) => print({ id, error: { code: -32600, message } })
  const text = params?.input?.at(-1)?.text
  const askPermission = (command) => print({ id: 'zgoda', method: 'item/commandExecution/requestApproval', params: { threadId: state.thread, itemId: 'p', command } })
  const io = { state, wait, print, die, say, search, heard, end, ok, no, askPermission }
  if (method === 'account/read') ok({ account: { type: 'chatgpt', planType: 'plus' } })
  else if (method === 'config/read') ok({ config: {} })
  else if (method === 'thread/start') { state.thread = 't' + ++turn; state.options = params; ok({ thread: { id: state.thread } }) }
  else if (method === 'turn/start') { ok({ turn: { id: 'u' + turn } }); play({ type: 'prompt', n: turn, text }, io) }
  else if (method === 'turn/steer') play({ type: 'steer', id: params.clientUserMessageId, text }, io)
  else if (id === 'zgoda') play({ type: 'permission', decision: result.decision }, io)
  else if (method === 'turn/interrupt') { ok(); play({ type: 'cancel' }, io); end('interrupted') }
  else if (id !== undefined) ok()
})`)

const claude = (play) => PROGRAM(play, `
let count = 0
const assistant = (...content) => print({ type: 'assistant', message: { id: 'm', content } })
const io = { state, wait, print, die,
  say: (text) => assistant({ type: 'text', text }),
  search: (id = 's1') => assistant({ type: 'tool_use', id, name: 'WebSearch', input: {} }),
  found: (id = 's1') => print({ type: 'user', uuid: 'x', message: { content: [{ type: 'tool_result', tool_use_id: id, content: 'wynik' }] } }),
  askPermission: (command, id = 'zgoda') => print({ type: 'control_request', request_id: id, request: { subtype: 'can_use_tool', tool_name: 'PowerShell', input: { command } } }),
  heard: (uuid) => print({ type: 'user', isReplay: true, uuid, message: { content: [] } }),
  end: (result, more) => print({ type: 'result', subtype: 'success', is_error: false, result, ...more }),
}
lines.on('line', (line) => {
  const { uuid, priority, message, response } = JSON.parse(line)
  if (response) return play({ type: 'permission', ...response.response }, io)
  play({ type: count++ ? 'steer' : 'prompt', id: uuid, priority, text: message.content.at(-1).text }, io)
})`)

const agy = (play) => PROGRAM(play, `
let sessions = 0, count = 0
lines.on('line', (line) => {
  const { id, method, params, result } = JSON.parse(line)
  const ok = (result = {}) => print({ id, result })
  const sessionId = params?.sessionId ?? state.session
  const update = (update) => print({ method: 'session/update', params: { sessionId, update } })
  const io = { state, wait, print, die, ok,
    say: (text, messageId = '1') => update({ sessionUpdate: 'agent_message_chunk', messageId, content: { type: 'text', text } }),
    search: () => update({ sessionUpdate: 'tool_call', toolCallId: 's', title: 'szukanie', status: 'in_progress' }),
    askPermission: () => print({ id: 'zgoda', method: 'session/request_permission', params: { sessionId, toolCall: { title: 'rm' }, options: [{ optionId: 'tak', kind: 'allow_once' }, { optionId: 'nie', kind: 'reject_once' }] } }),
    end: (stopReason = 'end_turn') => ok({ stopReason }),
  }
  if (method === 'session/new') { state.session = 'sesja' + ++sessions; ok({ sessionId: state.session, configOptions: [] }) }
  else if (method === 'session/prompt') play({ type: 'prompt', n: ++count, session: sessionId, blocks: params.prompt.length, text: params.prompt.at(-1).text }, io)
  else if (method === 'session/cancel') play({ type: 'cancel' }, io)
  else if (id === 'zgoda') play({ type: 'permission', outcome: result.outcome }, io)
  else if (id !== undefined) ok({})
})`)

const node = () => process.execPath

/** Buduje całą aplikację bez okna i podstawia ją pod `fetch` czatu. */
export async function openStage(t, { accounts, team = {}, agent = 'byte', permission = () => assert.fail('nieoczekiwane pytanie o zgodę') }) {
  const folder = mkdtempSync(path.join(os.tmpdir(), 'meldbot-sesja-'))
  const build = {
    chatgpt: (play) => createChatGPT({ folder, ask: permission, command: node, before: ['-e', codex(play), '--'] }),
    claude: (play) => createClaude({ folder, ask: permission, command: node, before: ['-e', claude(play), '--'] }),
    antigravity: (play) => createAntigravity({ folder, ask: permission, command: node, args: ['-e', agy(play)] }),
    grok: (play) => createGrok({ fetch: play }),
  }
  const providers = Object.entries(accounts).map(([id, play]) => build[id](play))
  const settings = {
    values: { grok: { apiKey: 'klucz' } },
    agents: Object.fromEntries(Object.entries(team).map(([id, provider]) => [id, { provider, model: '', think: false, notes: '' }])),
  }
  const chat = createChat({ providers, settings: { load: () => settings } })
  const hub = createHub({ chat, store: openStore(folder), asks: createAsks() })
  const handle = createApi({ hub, chat })
  t.mock.method(globalThis, 'fetch', (url, init) => handle(new Request(new URL(url, 'http://localhost'), init)))
  const mirror = await openMirror({ load: async () => ({}), save() {} })
  mirror.start()
  t.after(() => {
    mirror.close()
    hub.close()
    providers.forEach((provider) => provider.stop?.())
    // Windows zwalnia folder roboczy dopiero po zakończeniu procesu.
    return rm(folder, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 })
  })

  let ids = 0
  const sent = []
  const until = async (ready) => {
    while (!ready()) {
      await new Promise((resolve) => {
        const leave = mirror.subscribe(() => {
          leave()
          resolve()
        })
      })
    }
  }
  await until(() => mirror.read().online)
  const post = (text) => {
    sent.push(text)
    mirror.send({ chat: 'rozmowa', agent, think: false, message: { id: `w${++ids}`, role: 'user', text, at: 0 } })
  }
  const app = {
    get messages() {
      return mirror.read().chats[0]?.messages ?? []
    },
    get turn() {
      return mirror.read().turns.rozmowa ?? null
    },
    /** Nowe pytanie. Nie czeka na odpowiedź. */
    ask: post,
    /** Dopisek w trakcie odpowiedzi. */
    steer: post,
    /** Przerywa odpowiedź i czeka, aż urządzenie to zobaczy. */
    async stop() {
      await mirror.stop('rozmowa')
      await app.finished()
    },
    /** Ponawia od ostatniej wiadomości użytkownika, jak przycisk pod odpowiedzią. */
    async retry() {
      await command('retry', { chat: 'rozmowa', after: app.messages.at(-1).id })
      await until(() => app.turn)
    },
    /** Czeka, aż na ekranie pojawi się tekst, także w pracy zespołu. */
    sees: (text) => until(() => JSON.stringify([app.messages, app.turn?.tail ?? []]).includes(text)),
    /** Czeka na koniec odpowiedzi, razem z tą na niedoczytane dopiski. */
    finished: () => until(() => !app.turn),
    /** Rozmowa w skrócie: `>` użytkownik, `~` komunikat z pracy, `!` błąd, reszta to odpowiedzi. */
    get screen() {
      return app.messages.flatMap(({ role, text, step, team, error }) => [
        ...(team ? [`[${team.map(({ agent, state }) => `${agent}: ${state}`).join(', ')}]`] : []),
        ...(text ? [`${role === 'user' ? '> ' : step ? '~ ' : ''}${text}`] : []),
        ...(error ? [`! ${error}`] : []),
      ])
    },
  }

  /** Zasady, które muszą obowiązywać po każdej sesji. */
  function check() {
    assert.equal(app.turn, null, 'scenariusz powinien poczekać na koniec odpowiedzi')
    const said = app.messages.filter(({ role }) => role === 'user')
    assert.deepEqual(said.map(({ text }) => text).sort(), [...sent].sort(), 'żadna wiadomość użytkownika nie ginie ani się nie powtarza')
    for (const { text, delivery } of said) assert.ok(delivery, `wiadomość „${text}” nie może wiecznie czekać`)
    for (const { text, team = [] } of app.messages) {
      assert.doesNotMatch(text, /"zadania"|"wiadomosc"|\[object Object\]/, 'użytkownik nie widzi wewnętrznych danych')
      for (const { state } of team) assert.notEqual(state, 'working', 'po końcu nikt już nie pracuje')
    }
    // To, co urządzenie złożyło ze zmian, musi być tym samym, co ma serwer.
    assert.deepEqual(app.messages, hub.snapshot().chats[0].messages)
    assert.throws(() => chat.steer({ chat: 'rozmowa', message: { id: 'x', role: 'user', text: 'x' } }), { code: 'not-found' }, 'skończona odpowiedź nie przyjmuje dopisków')
  }
  return { app, check }
}
