// Subskrypcja ChatGPT przez oficjalne `codex app-server`, przeznaczone do wbudowywania w inne aplikacje.
// Loguje się samo `codex`; Meldbot nie czyta jego tokenów.
import { createChannel } from '../core/channel.js'
import { ChatError } from '../core/ports.js'
import { createConnection, findCommand, localApps, signedOut } from './process.js'
import { toParts } from './transcript.js'

const LOGIN = 'codex login'
// Sam czat: bez powłoki, wtyczek, przeglądarki, plików i sterowania komputerem. Piaskownica i tak jest tylko do odczytu.
// `code_mode_host` musi zostać włączony: przez niego działa wyszukiwarka. Sam nie ma dostępu do plików ani sieci.
const DISABLED = [
  'shell_tool', 'unified_exec', 'view_image', 'apps', 'plugins', 'hooks', 'multi_agent',
  'browser_use', 'browser_use_external', 'computer_use',
]
const ARGS = ['app-server', ...DISABLED.flatMap((feature) => ['--disable', feature])]
const toInput = (messages) =>
  toParts(messages).map(({ text, image }) => (image ? { type: 'image', url: image.url } : { type: 'text', text, text_elements: [] }))
const LIMITS = new Set(['usageLimitExceeded', 'rateLimitExceeded', 'sessionBudgetExceeded'])

/** @returns {import('../core/ports.js').Provider & {stop(): void}} */
export function createChatGPT({
  folder,
  command = () => findCommand('codex', [localApps('Programs', 'OpenAI', 'Codex', 'bin')]),
  before = [],
}) {
  const turns = new Map()

  const connection = createConnection({
    label: 'ChatGPT',
    command,
    args: [...before, ...ARGS],
    folder,
    async greet(link) {
      await link.call('initialize', { clientInfo: { name: 'meldbot', title: 'Meldbot', version: '1.0.0' } })
      link.notify('initialized', {})
    },
    onNotify(method, params) {
      const turn = turns.get(params?.threadId)
      if (method === 'item/completed') turn?.onItem(params.item)
      if (method === 'turn/completed') turn?.done(params.turn)
    },
    // Czat nie ma działań wymagających zgody, więc każdą prośbę odrzucamy.
    onRequest: async (method) => (method.endsWith('/requestApproval') ? { decision: 'decline' } : undefined),
  })

  async function connect() {
    const link = await connection.get()
    const { account } = await link.call('account/read', { refreshToken: false })
    if (!account) throw signedOut('ChatGPT', LOGIN)
    return { link, account }
  }

  /** Odpowiedź rusza od razu, a zdarzenia zbiera kolejka, bo dopisek może przyjść w każdej chwili. */
  function answer(link, threadId, messages, effort, signal) {
    const out = createChannel()
    const { promise, resolve } = Promise.withResolvers()
    let held = null
    const release = (step) => {
      if (held) out.push(held)
      if (held && step) out.push({ step: true })
      held = null
    }
    turns.set(threadId, {
      done: resolve,
      onItem({ type, text, phase, clientId }) {
        // Nie każdy model oznacza komentarze; wtedy poznajemy je po tym, że praca trwa dalej.
        if (type !== 'userMessage' && type !== 'reasoning') release(true)
        if (type === 'agentMessage') held = text
        if (phase === 'commentary') release(true)
        if (type === 'userMessage' && clientId) {
          release(false)
          out.push({ steered: clientId })
        }
      },
    })
    const started = link.call('turn/start', { threadId, input: toInput(messages), effort })
    const interrupt = () =>
      void started.then(({ turn }) => link.call('turn/interrupt', { threadId, turnId: turn.id })).catch(() => {})
    signal.addEventListener('abort', interrupt, { once: true })
    if (signal.aborted) interrupt()

    async function finish() {
      await started
      const { status, error } = await Promise.race([promise, link.closed])
      if (signal.aborted) return
      if (status !== 'completed') {
        if (error?.codexErrorInfo === 'unauthorized') throw signedOut('ChatGPT', LOGIN)
        const code = LIMITS.has(error?.codexErrorInfo) ? 'limit' : 'model'
        throw new ChatError(code, `ChatGPT: ${error?.message ?? 'odpowiedź została przerwana'}`)
      }
      release(false)
    }
    finish()
      .then(() => out.close(), out.close)
      .finally(() => {
        signal.removeEventListener('abort', interrupt)
        turns.delete(threadId)
        link.call('thread/unsubscribe', { threadId }).catch(() => {})
      })

    return {
      [Symbol.asyncIterator]: () => out[Symbol.asyncIterator](),
      steer(message) {
        // Odmowa znaczy, że odpowiedź właśnie się skończyła.
        started
          .then(({ turn }) =>
            link.call('turn/steer', { threadId, expectedTurnId: turn.id, clientUserMessageId: message.id, input: toInput([message]) }))
          .catch(() => {})
      },
    }
  }

  return {
    id: 'chatgpt',
    label: 'ChatGPT',
    via: 'Codex',
    login: LOGIN,
    install: 'https://learn.chatgpt.com/codex/cli',
    note: 'Odpowiedzi zużywają limity Twojego konta. To sam czat z wyszukiwarką, bez dostępu do poleceń.',
    fields: [{ name: 'model', label: 'Model', type: 'select' }],

    async describe() {
      const { link, account } = await connect()
      const { data } = await link.call('model/list', { limit: 100 })
      const visible = data.filter(({ hidden }) => !hidden)
      const plan = account.type === 'chatgpt' ? account.planType : 'klucz API'
      return {
        plan: plan[0].toUpperCase() + plan.slice(1),
        fields: {
          model: {
            value: (visible.find(({ isDefault }) => isDefault) ?? visible[0])?.model ?? '',
            options: visible.map(({ model, displayName }) => ({ value: model, name: displayName })),
          },
        },
      }
    },

    async reply({ messages, think, instructions }, { model }, signal) {
      const { link } = await connect()
      // Serwery MCP z ustawień użytkownika mogłyby działać na jego komputerze, więc je wyłączamy.
      const { config } = await link.call('config/read', {})
      const servers = Object.keys(config.mcp_servers ?? {}).map((name) => [name, { enabled: false }])
      const { thread } = await link.call('thread/start', {
        cwd: folder,
        model: model || null,
        approvalPolicy: 'never',
        sandbox: 'read-only',
        ephemeral: true,
        baseInstructions: instructions,
        config: { project_doc_max_bytes: 0, web_search: 'live', mcp_servers: Object.fromEntries(servers) },
      })
      return answer(link, thread.id, messages, think ? 'high' : 'low', signal)
    },

    stop: () => connection.stop(),
  }
}
