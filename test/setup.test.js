import assert from 'node:assert/strict'
import { test } from 'node:test'
import { isNewServer, shareAccounts } from '../src/lib/setup.ts'

const subscription = { id: 'claude', login: 'claude login', fields: [{ name: 'model', type: 'select', filled: true }] }
const keyed = (filled) => ({ id: 'api', fields: [{ name: 'key', type: 'secret', filled }, { name: 'model', type: 'text', filled: true }] })
const free = { provider: 'claude', model: '', ready: true, assigned: false, rev: 0 }
const status = { editable: true, locked: false, providers: [subscription, keyed(false)], agents: { meldbot: free }, editor: free }

test('a server is new only until someone chooses an account, saves a key or starts a chat', () => {
  assert.equal(isNewServer(status, []), true)
  assert.equal(isNewServer({ ...status, editor: undefined }, []), true)
  assert.equal(isNewServer(status, [{ id: 'main', messages: [] }]), true, 'the empty main chat is always there')
  assert.equal(isNewServer(status, [{ id: 'main', messages: [{ id: 'm' }] }]), false)
  assert.equal(isNewServer({ ...status, agents: { meldbot: { ...free, assigned: true } } }, []), false)
  assert.equal(isNewServer({ ...status, editor: { ...free, assigned: true } }, []), false)
  assert.equal(isNewServer({ ...status, providers: [subscription, keyed(true)] }, []), false)
})

test('a server where accounts cannot be connected here is not offered them', () => {
  assert.equal(isNewServer({ ...status, editable: false }, []), false)
  assert.equal(isNewServer({ ...status, locked: true }, []), false)
  assert.equal(isNewServer({ ...status, providers: [keyed(false)] }, []), false)
})

const account = (id, model) => ({ provider: { id }, details: model === undefined ? null : { fields: model ? { model: { value: model } } : {} }, error: null })

test('free agents get the connected accounts in turn, and a chosen one stays as it was', () => {
  const agents = { meldbot: { ...free, rev: 2 }, byte: { ...free, assigned: true, rev: 5 }, luna: free, atlas: free }
  assert.deepEqual(shareAccounts(agents, [account('chatgpt'), account('claude', 'opus'), account('antigravity', '')]), {
    meldbot: { provider: 'claude', model: 'opus', rev: 2 },
    luna: { provider: 'antigravity', model: '', rev: 0 },
    atlas: { provider: 'claude', model: 'opus', rev: 0 },
  })
})

test('without a connected account or a free agent there is nothing to share out', () => {
  assert.deepEqual(shareAccounts({ meldbot: free }, [account('claude')]), {})
  assert.deepEqual(shareAccounts({ meldbot: free }, []), {})
  assert.deepEqual(shareAccounts({ meldbot: { ...free, assigned: true } }, [account('claude', 'opus')]), {})
})
