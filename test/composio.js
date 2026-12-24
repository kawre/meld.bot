// A stand-in for Composio, built from its documented answers (REST v3.1). Meldbot was never tried against the real one here.
// On its own it is a server for looking at the interface: node test/composio.js 5310
import { once } from 'node:events'
import { createServer } from 'node:http'

export const KEY = 'ak_Made/Up+0123456789'
const hint = (...tags) => ({ tags, version: '20261201_00' })
const text = { type: 'string', description: 'A text.' }
const input = (properties, ...required) => ({ input_parameters: { type: 'object', title: 'Request', properties, required } })
const TOOLS = [
  { slug: 'GMAIL_FETCH_EMAILS', name: 'Fetch emails', description: 'Fetches e-mails.', app: 'gmail', ...hint('readOnlyHint', 'important'), ...input({ query: text, max_results: { type: 'integer', default: 1, examples: [1] } }) },
  { slug: 'GMAIL_SEND_EMAIL', name: 'Send Email', description: 'Sends an e-mail.', app: 'gmail', ...hint('createHint', 'important'), ...input({ recipient_email: text, subject: text, body: text, cc: { type: 'array', items: { type: 'string' } } }, 'recipient_email') },
  { slug: 'GMAIL_DELETE_MESSAGE', name: 'Delete message', description: 'Deletes for good.', app: 'gmail', ...hint('readOnlyHint'), ...input({ id: text }, 'id') },
  { slug: 'GMAIL_ODD_THING', name: 'Odd thing', description: 'Has no marks.', app: 'gmail', ...hint(), ...input({}) },
  { slug: 'NOTION_SEARCH', name: 'Search', description: 'Searches pages.', app: 'notion', ...hint('readOnlyHint'), ...input({ query: text }) },
]
const APPS = [['gmail', 'Gmail'], ['notion', 'Notion'], ['trello', 'Trello'], ['ownapp', 'Own registration', []]]

/** `state` can be changed while it runs; `state.answer(tool, body)` is what an action returns: data, or `{ status, body }`; status 0 never answers. */
export async function startComposio(port = 0) {
  const state = {
    key: KEY, down: undefined, accounts: new Map(), configs: [], calls: [], tools: structuredClone(TOOLS),
    answer: (tool) => ({ messages: [{ subject: `From ${tool.slug}` }] }),
    /** The user signs in on the page behind the link. */
    signIn: (id, status = 'ACTIVE') => void (state.accounts.get(id).status = status),
    ran: () => state.calls.filter(({ path }) => path.startsWith('tools/execute/')),
  }
  let next = 0
  const error = (status, message, code = status) => [status, { error: { message, slug: 'Made_Up', status, code, request_id: 'req_1' } }]
  const items = (list) => [200, { items: list, next_cursor: null, total_pages: 1, current_page: 1, total_items: list.length }]
  const toolOf = ({ app, ...tool }) => ({ ...tool, toolkit: { slug: app, name: app, logo: '' }, available_versions: [tool.version], is_deprecated: false })
  const appOf = ([slug, name, ways = ['OAUTH2']]) => ({ slug, name, auth_schemes: ['OAUTH2'], composio_managed_auth_schemes: ways, meta: { description: `${name} for tests` } })

  function route(method, path, query, body) {
    const [kind, id, more] = path.split('/')
    if (kind === 'toolkits') {
      const found = APPS.filter(([slug]) => (id ? slug === id : slug.includes(query.get('search')?.toLowerCase() ?? '')))
      return !id ? items(found.map(appOf)) : found[0] ? [200, appOf(found[0])] : error(404, 'Toolkit not found')
    }
    if (kind === 'auth_configs' && method === 'GET') return items(state.configs.filter(({ toolkit }) => toolkit.slug === query.get('toolkit_slug')))
    if (kind === 'auth_configs') {
      state.configs.push({ id: `ac_${++next}`, status: 'ENABLED', toolkit: body.toolkit })
      return [201, { toolkit: body.toolkit, auth_config: { id: `ac_${next}`, auth_scheme: 'OAUTH2', is_composio_managed: true } }]
    }
    if (path === 'connected_accounts/link') {
      const config = state.configs.find((one) => one.id === body.auth_config_id)
      const account = { id: `ca_${++next}`, word_id: `${config.toolkit.slug}_red-castle`, alias: null, toolkit: config.toolkit, status: 'INITIATED', user: body.user_id, is_disabled: false }
      state.accounts.set(account.id, account)
      return [201, { link_token: `lk_${next}`, redirect_url: `${state.page}/link/${account.id}`, expires_at: new Date(Date.now() + 600_000).toISOString(), connected_account_id: account.id }]
    }
    if (kind === 'connected_accounts' && !id) return items([...state.accounts.values()].filter(({ user }) => user === query.get('user_ids')))
    if (kind === 'connected_accounts') {
      const account = state.accounts.get(id)
      if (!account) return error(404, 'Connected account not found')
      if (method === 'DELETE') state.accounts.delete(id)
      return [200, method === 'DELETE' ? { success: true } : account]
    }
    if (kind === 'tools' && id !== 'execute') {
      const words = (query.get('query') ?? '').toLowerCase().split(' ')
      if (id) return ((tool) => (tool ? [200, toolOf(tool)] : error(404, 'Tool not found')))(state.tools.find(({ slug }) => slug === id))
      const mine = state.tools.filter(({ app, tags }) => app === query.get('toolkit_slug') && (query.get('important') !== 'true' || tags.includes('important')))
      return items(mine.filter(({ slug }) => words.some((word) => slug.toLowerCase().includes(word))).map(toolOf))
    }
    const tool = state.tools.find(({ slug }) => slug === more)
    if (state.accounts.get(body.connected_account_id)?.status !== 'ACTIVE') return error(422, 'Connected account is not active')
    const data = state.answer(tool, body)
    if (data && 'status' in data) return [data.status, data.body]
    return [200, { data, error: null, successful: true, log_id: 'log_1' }]
  }

  const server = createServer(async (req, res) => {
    const url = new URL(req.url, state.url)
    if (url.pathname.startsWith('/link/')) {
      state.signIn(url.pathname.slice(6))
      return res.end('Signed in. You can close this page.')
    }
    const raw = (await req.toArray()).join('')
    const body = raw ? JSON.parse(raw) : undefined
    const path = url.pathname.replace('/api/v3.1/', '')
    state.calls.push({ method: req.method, path, query: Object.fromEntries(url.searchParams), body })
    const [status, data] = req.headers['x-api-key'] !== state.key ? error(401, `Invalid API key ${req.headers['x-api-key']}`) : state.down ?? route(req.method, path, url.searchParams, body)
    if (status === 0) return
    res.writeHead(status, { 'content-type': 'application/json' }).end(typeof data === 'string' ? data : JSON.stringify(data))
  }).listen(port, '127.0.0.1')
  await once(server, 'listening')
  state.url = `http://127.0.0.1:${server.address().port}`
  state.page = state.url
  state.close = () => {
    server.closeAllConnections()
    server.close()
  }
  return state
}

if (import.meta.main) {
  const { url } = await startComposio(Number(process.argv[2] ?? 5310))
  console.log(`A stand-in for Composio: ${url}, its key: ${KEY}`)
}
