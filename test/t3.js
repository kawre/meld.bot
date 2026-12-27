// A stand-in for T3 Code: its sign-in and the tools it gives to agents from outside, with the same shapes.
import { createHash, randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { createServer } from 'node:http'

export async function startT3() {
  const state = { url: '', token: '', codes: new Map(), revoked: [], calls: [], threads: new Map(), uploads: new Map(), sessions: new Set(), stream: false, down: false, refuse: undefined }
  let count = 0

  const metadata = {
    '/.well-known/oauth-protected-resource/mcp': () => ({ resource: `${state.url}/mcp`, authorization_servers: [state.url], scopes_supported: ['orchestration:read', 'orchestration:operate'] }),
    '/.well-known/oauth-authorization-server': () => ({
      issuer: state.url, authorization_endpoint: `${state.url}/oauth/mcp/authorize`, token_endpoint: `${state.elsewhere ?? state.url}/oauth/mcp/token`,
      registration_endpoint: `${state.url}/oauth/mcp/register`, revocation_endpoint: `${state.url}/oauth/mcp/revoke`,
    }),
  }
  const tools = {
    t3_project_list: ({ cursor }) => (cursor ? { projects: [{ id: 'p2', title: 'Shop', workspaceRoot: '/code/shop' }], nextCursor: null } : { projects: [{ id: 'p1', title: 'Meldbot', workspaceRoot: '/code/meldbot' }], nextCursor: 1 }),
    orchestrator_capabilities: ({ search }) => ({ providers: [
      { providerInstanceId: 'codex', displayName: 'Codex', canRunChildTask: true, models: [{ id: 'gpt-x', options: [{ id: 'reasoningEffort', values: ['low', 'medium', 'high'], default: 'low' }, { id: 'serviceTier', values: ['default', 'priority'], default: 'default' }] }, ...(search === 'gpt-old' ? [{ id: 'gpt-old', options: [{ id: 'reasoningEffort', values: ['low', 'high'], default: 'low' }] }] : [])] },
      { providerInstanceId: 'claudeAgent', displayName: 'Claude', canRunChildTask: true, models: [{ id: 'sonnet-x', label: 'Sonnet X', options: [{ id: 'effort', values: ['low', 'medium', 'high', 'max'], default: 'medium' }] }] },
      { providerInstanceId: 'opencode', displayName: 'OpenCode', canRunChildTask: true, models: [{ id: 'some/plain' }, { id: 'some/variant', options: [{ id: 'variant', values: ['t3:default', 'low', 'max'], default: 't3:default' }] }] },
      { providerInstanceId: 'off', displayName: 'Off', canRunChildTask: false, models: [{ id: 'z' }] },
    ] }),
    t3_attachment_prepare_upload({ upload }) {
      const attachmentId = `pending-${++count}`
      state.uploads.set(attachmentId, { ...upload })
      return { attachmentId, relativeUrl: `${state.away ?? ''}/api/attachments/upload/${attachmentId}`, expiresAt: Date.now() + 60_000 }
    },
    t3_thread_send_attachments: ({ threadId, message }) => tools.t3_thread_send({ threadId, message }),
    t3_thread_list: () => ({ threads: [...state.threads.values()].map(({ threadId, title, status, settled = false }) => ({ threadId, title, projectId: 'p1', status, settled, providerInstanceId: 'codex', model: 'gpt-x' })) }),
    t3_thread_launch({ title, message, clientRequestId, modelSelection = { instanceId: 'codex', model: 'gpt-x' } }) {
      const same = [...state.threads.values()].find(({ request }) => request === clientRequestId)
      if (same) return { threadId: same.threadId, runId: same.run, status: 'starting' }
      const thread = { threadId: `t${++count}`, title, status: 'running', run: `r${count}`, runs: [`r${count}`], request: clientRequestId, selection: modelSelection, items: [{ type: 'user_message', text: message, runId: `r${count}` }], waiting: [] }
      state.threads.set(thread.threadId, thread)
      return { threadId: thread.threadId, runId: thread.run, status: 'starting' }
    },
    t3_thread_read: ({ threadId, limit, beforePosition }) => {
      const { title, status, items: all, runs } = find(threadId)
      const end = beforePosition ?? all.length
      const from = Math.max(0, end - limit)
      const items = all.slice(from, end)
      return { thread: { threadId, title, status, providerInstanceId: 'codex', model: 'gpt-x', branch: 't3/work', latestRunId: find(threadId).run, activeRunId: status === 'running' ? find(threadId).run : null, pendingBackgroundTasks: find(threadId).watching ? [{ kind: 'monitor', awaited: true }] : [], pendingRequestCount: find(threadId).permission ? 1 : 0 }, recentRuns: runs.map((runId, ordinal) => ({ runId, ordinal })).toReversed(), ...(from > 0 && { earlierPosition: from }), items }
    },
    t3_thread_configure({ threadId, modelSelection }) {
      const thread = find(threadId)
      if (!modelSelection) return { threadId, modelSelection: { ...thread.selection, ...(thread.selection.options && { options: Object.entries(thread.selection.options).map(([id, value]) => ({ id, value })) }) }, runtimeMode: 'full-access', interactionMode: 'default' }
      thread.selection = modelSelection
      return { sequence: ++count }
    },
    t3_thread_send({ threadId, message }) {
      const thread = find(threadId)
      Object.assign(thread, { status: 'running', run: `r${++count}`, settled: false })
      thread.runs.push(thread.run)
      thread.items.push({ type: 'user_message', text: message, runId: thread.run })
      return { threadId, runId: thread.run, status: 'starting', delivery: 'started' }
    },
    async t3_thread_wait({ threadId, runId }) {
      const thread = find(threadId)
      if (thread.asking) return { threadId, runId, status: 'running', timedOut: false, pendingQuestionRequestIds: ['q'] }
      if (thread.status === 'running' && (!runId || runId === thread.run)) await Promise.race([new Promise((resolve) => thread.waiting.push(resolve)), new Promise((resolve) => setTimeout(resolve, 30))])
      const status = runId && runId !== thread.run ? 'completed' : thread.status
      return { threadId, runId, status, timedOut: status === 'running' }
    },
    t3_thread_interrupt({ threadId, stop }) {
      const thread = find(threadId)
      const end = () => {
        if (stop) thread.watching = false
        if (thread.status === 'running') state.end(threadId, undefined, 'interrupted')
      }
      if (state.slow) setTimeout(end, state.slow)
      else end()
      return { threadId, status: 'interrupt_requested' }
    },
    t3_thread_organize({ threadId, action }) {
      const thread = find(threadId)
      if (action !== 'settle') throw Object.assign(new Error('Not here.'), { code: 'invalid_request' })
      if (thread.status === 'running' || thread.watching) throw Object.assign(new Error(`Thread ${threadId} is still running. Stop it before settling.`), { code: 'orchestration_error' })
      thread.settled = true
      return { sequence: ++count }
    },
  }
  function find(id) {
    const thread = state.threads.get(id)
    if (!thread) throw Object.assign(new Error('Thread was not found.'), { code: 'thread_not_found' })
    return thread
  }
  state.end = (id, text, status = 'completed') => {
    const thread = state.threads.get(id)
    thread.status = status
    if (text) thread.items.push({ type: 'assistant_message', text, runId: thread.run })
    for (const go of thread.waiting.splice(0)) go()
  }
  /** Something the coding agent waited for has happened, so it goes on by itself. */
  state.resume = (id) => {
    const thread = Object.assign(state.threads.get(id), { status: 'running', run: `r${++count}` })
    thread.runs.push(thread.run)
  }
  /** What the user does in the browser: agrees, and copies the address it ended at. */
  state.agree = (page) => {
    const query = new URL(page).searchParams
    const code = randomUUID()
    state.codes.set(code, query)
    return `${query.get('redirect_uri')}?${new URLSearchParams({ code, state: query.get('state'), iss: state.url })}`
  }

  async function rpc(req, res, body) {
    if (req.headers.authorization !== `Bearer ${state.token}` || !state.token) return res.writeHead(401).end()
    if (state.down) return res.writeHead(502).end()
    const { id, method, params } = JSON.parse(body)
    if (method === 'initialize') {
      const session = randomUUID()
      state.sessions.add(session)
      return res.writeHead(200, { 'content-type': 'application/json', 'mcp-session-id': session }).end(JSON.stringify({ jsonrpc: '2.0', id, result: { protocolVersion: '2025-06-18', capabilities: {} } }))
    }
    if (!state.sessions.has(req.headers['mcp-session-id'])) return res.writeHead(404).end()
    if (id === undefined) return res.writeHead(202).end()
    state.calls.push({ tool: params.name, input: params.arguments })
    let result
    try {
      if (state.refuse) throw Object.assign(new Error(state.refuse), { code: 'capability_denied' })
      result = { content: [{ type: 'text', text: JSON.stringify(await tools[params.name](params.arguments)) }] }
    } catch ({ code, message }) {
      result = { isError: true, content: [{ type: 'text', text: JSON.stringify({ _tag: 'OrchestratorMcpFailure', code, message }) }] }
    }
    if (state.cut?.(params.name)) return res.destroy()
    const answer = JSON.stringify({ jsonrpc: '2.0', id, result })
    if (!state.stream) return res.writeHead(200, { 'content-type': 'application/json' }).end(answer)
    res.writeHead(200, { 'content-type': 'text/event-stream' }).end(`event: message\ndata: {"jsonrpc":"2.0","method":"notifications/progress"}\n\nevent: message\ndata: ${answer}\n\n`)
  }

  const server = createServer(async (req, res) => {
    const chunks = []
    for await (const chunk of req) chunks.push(chunk)
    const body = Buffer.concat(chunks).toString()
    const { pathname } = new URL(req.url, 'http://x')
    const json = (data, status = 200) => res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(data))
    if (metadata[pathname]) return json(metadata[pathname]())
    if (pathname.startsWith('/api/attachments/upload/')) {
      const file = state.uploads.get(pathname.split('/').at(-1))
      if (state.full) return res.writeHead(507).end()
      if (Number(req.headers['content-length']) !== file?.sizeBytes) return res.writeHead(400).end()
      Object.assign(file, { data: Buffer.concat(chunks), authorization: req.headers.authorization })
      return res.writeHead(204).end()
    }
    if (pathname === '/mcp') return rpc(req, res, body)
    if (pathname === '/oauth/mcp/register') return json({ client_id: 'client-1', redirect_uris: JSON.parse(body).redirect_uris }, 201)
    const given = new URLSearchParams(body)
    if (pathname === '/oauth/mcp/revoke') {
      state.revoked.push(given.get('token'))
      return res.writeHead(200).end()
    }
    if (pathname !== '/oauth/mcp/token') return res.writeHead(404).end()
    const asked = state.codes.get(given.get('code'))
    state.codes.delete(given.get('code'))
    const proven = asked && createHash('sha256').update(given.get('code_verifier')).digest('base64url') === asked.get('code_challenge')
    if (!proven || given.get('redirect_uri') !== asked.get('redirect_uri') || given.get('resource') !== `${state.url}/mcp`) return json({ error: 'invalid_grant' }, 400)
    state.token = `secret-${randomUUID()}`
    json({ access_token: state.token, token_type: 'Bearer', expires_in: 2_592_000 })
  }).listen(0, '127.0.0.1')
  await once(server, 'listening')
  state.url = `http://127.0.0.1:${server.address().port}`
  state.close = () => {
    server.closeAllConnections()
    server.close()
  }
  return state
}
