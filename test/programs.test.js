// Provider programs on the container server: only the ones the user picks are downloaded.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createChat } from '../core/chat.js'
import { ChatError } from '../core/ports.js'
import { createAccounts } from '../providers/accounts.js'
import { PROGRAMS } from '../providers/programs.js'
import { createApi } from '../server/api.js'

const settings = { load: () => ({ values: {} }), save() {} }
const post = (api, provider) =>
  api(new Request('http://localhost/api/download', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ provider }) }))

test('without a programs folder nothing can be downloaded, and sign-in is the usual one', async () => {
  const chat = createChat({ providers: createAccounts({ folder: '', ask: async () => false }), settings })
  assert.deepEqual(chat.status().providers.map(({ id, downloads, login }) => [id, downloads, login]), [
    ['chatgpt', false, 'codex login'], ['claude', false, 'claude auth login'], ['antigravity', false, 'agy login'],
  ])
  await assert.rejects(chat.download('claude'), { code: 'not-found' })
})

test('in the container every account is downloaded and signed in to inside the app', () => {
  const chat = createChat({ providers: createAccounts({ folder: '', ask: async () => false, programs: '/opt/programs' }), settings })
  assert.deepEqual(chat.status().providers.map(({ id, downloads, signsIn, login }) => [id, downloads, signsIn, login]),
    Object.entries(PROGRAMS).map(([id, { login }]) => [id, true, true, login]))
})

test('the API downloads only the given program and passes on the cause of an error', async () => {
  const got = []
  const provider = (id, download) => ({ id, label: id, fields: [], download })
  const chat = createChat({
    settings,
    providers: [
      provider('a', async () => void got.push('a')),
      provider('b', async () => { throw new ChatError('network', 'it failed') }),
      provider('c'),
    ],
  })
  const api = createApi({ hub: {}, chat })
  assert.equal((await post(api, 'a')).status, 200)
  assert.deepEqual(got, ['a'])
  const failed = await post(api, 'b')
  assert.deepEqual([failed.status, (await failed.json()).error], [502, 'it failed'])
  assert.equal((await post(api, 'c')).status, 404)
  assert.equal((await post(api, '../x')).status, 404)
})
