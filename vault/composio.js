// Composio's REST API (v3.1, https://docs.composio.dev/reference): only the calls Meldbot needs. The key never appears in an error.
import { ChatError } from '../core/ports.js'

/** The two regions have separate accounts, and a key does not say which one it is from. */
export const REGIONS = ['https://backend.composio.dev', 'https://backend-eu.composio.dev']
const PATIENCE = 20_000
/** Running an action also waits for the app itself. */
const RUN_PATIENCE = 60_000
const MAX_ANSWER = 5 * 1024 * 1024

export const wrongKey = () => new ChatError('setup', 'Composio does not accept this key. Copy it again from the settings of your project at Composio.')

/** What went wrong, without what Composio wrote: only the caller knows whether it may be shown. */
export class ComposioError extends ChatError {
  constructor(status, code, message, detail = '') {
    super(code, message)
    this.status = status
    this.detail = detail
  }
}

function problem(status, body) {
  const { message, code, slug } = Object(Object(body).error)
  const detail = [slug, message ?? Object(body).message].filter((part) => typeof part === 'string').join(': ')
  if (status === 401) return Object.assign(wrongKey(), { status, detail })
  if (status === 403) return new ComposioError(status, 'forbidden', 'This Composio key is not allowed to do this. Create one with full access to the project.', detail)
  if (status === 402 || (status === 429 && code !== 7800)) return new ComposioError(status, 'limit', "Composio's limit is used up. Try again later or check the usage of your account at Composio.", detail)
  if (status === 429) return new ComposioError(status, 'limit', 'Composio limits how often this app can be used. Try again in a minute.', detail)
  if (status >= 500) return new ComposioError(status, 'network', 'Composio has a problem right now. Try again in a moment.', detail)
  return new ComposioError(status, 'invalid', 'Composio rejected this. Try again, and if it repeats, update Meldbot.', detail)
}

/** Reads at most so much, because nobody checks how large an answer can be. */
async function read(response) {
  const chunks = []
  let size = 0
  for await (const chunk of response.body ?? []) {
    size += chunk.length
    if (size > MAX_ANSWER) throw new ComposioError(413, 'invalid', 'The answer from Composio is too large.', 'too large')
    chunks.push(chunk)
  }
  return Buffer.concat(chunks).toString('utf8')
}

/** @param {{fetch?: typeof fetch, patience?: number, runPatience?: number}} [options] */
export function createComposio({ fetch: send = fetch, patience = PATIENCE, runPatience = RUN_PATIENCE } = {}) {
  async function call({ base, key }, method, path, { query = {}, body, signal, wait = patience } = {}) {
    const url = new URL(`/api/v3.1/${path}`, base)
    for (const [name, value] of Object.entries(query)) url.searchParams.set(name, value)
    let response
    let text
    try {
      response = await send(url, {
        method, redirect: 'error', signal: AbortSignal.any([AbortSignal.timeout(wait), ...(signal ? [signal] : [])]),
        headers: { 'x-api-key': key, accept: 'application/json', ...(body && { 'content-type': 'application/json' }) },
        body: body && JSON.stringify(body),
      })
      text = await read(response)
    } catch (error) {
      if (error instanceof ChatError) throw error
      // Without the reason, which could quote what was sent.
      throw new ComposioError(0, 'network', 'Composio is not responding. Try again in a moment.')
    }
    let data
    try {
      data = JSON.parse(text)
    } catch {
      if (response.ok) throw new ComposioError(502, 'network', 'Composio has a problem right now. Try again in a moment.')
    }
    if (!response.ok) throw problem(response.status, data)
    return Object(data)
  }
  const list = (data) => (Array.isArray(data.items) ? data.items : [])
  const part = encodeURIComponent

  return {
    /** The accounts of this user id. Shared ones are not listed. */
    accounts: async (to, user, signal) => list(await call(to, 'GET', 'connected_accounts', { query: { user_ids: user, limit: 100 }, signal })),
    account: (to, id, signal) => call(to, 'GET', `connected_accounts/${part(id)}`, { signal }),
    /** Also takes the rights away at the app itself, where the app allows it. */
    removeAccount: (to, id) => call(to, 'DELETE', `connected_accounts/${part(id)}`, { query: { revoke_on_delete: true } }),
    toolkits: async (to, search) => list(await call(to, 'GET', 'toolkits', { query: { search, limit: 30, sort_by: 'usage' } })),
    toolkit: (to, id) => call(to, 'GET', `toolkits/${part(id)}`),
    /** The settings of signing in to an app, with Composio's own registration at it. One for each app is enough. */
    async authConfig(to, id) {
      const known = list(await call(to, 'GET', 'auth_configs', { query: { toolkit_slug: id, is_composio_managed: true, limit: 20 } }))
        .find(({ status, toolkit }) => status !== 'DISABLED' && toolkit?.slug?.toLowerCase() === id)
      if (known) return known.id
      const { auth_config: made } = await call(to, 'POST', 'auth_configs', { body: { toolkit: { slug: id }, auth_config: { type: 'use_composio_managed_auth' } } })
      return made?.id
    },
    link: (to, config, user) => call(to, 'POST', 'connected_accounts/link', { body: { auth_config_id: config, user_id: user } }),
    tools: async (to, app, query, signal) => {
      const data = await call(to, 'GET', 'tools', { query: { toolkit_slug: app, toolkit_versions: 'latest', limit: 8, ...query }, signal })
      return { items: list(data), more: Boolean(data.next_cursor) }
    },
    tool: (to, slug, signal) => call(to, 'GET', `tools/${part(slug)}`, { query: { toolkit_versions: 'latest' }, signal }),
    /** Never tried again by itself: nobody knows whether the first time worked. */
    run: (to, slug, { account, user, version, input }, signal) =>
      call(to, 'POST', `tools/execute/${part(slug)}`, { body: { connected_account_id: account, user_id: user, version, arguments: input }, signal, wait: runPatience }),
  }
}
