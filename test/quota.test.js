import assert from 'node:assert/strict'
import test from 'node:test'
import { remainingQuota } from '../src/lib/quota.ts'

test('remaining quota projects the average pace through reset for each window', () => {
  assert.deepEqual(remainingQuota({ used: 20, resetsAt: 9000 }, 5, 0), { remaining: 80, projected: 60 })
  assert.deepEqual(remainingQuota({ used: 70, resetsAt: 302400 }, 168, 0), { remaining: 30, projected: 0 })
  assert.deepEqual(remainingQuota({ used: 0 }, 5, 0), { remaining: 100 })
  assert.deepEqual(remainingQuota({ used: 100, resetsAt: 10 }, 5, 10000), { remaining: 0 })
  assert.deepEqual(remainingQuota({ used: 0, resetsAt: 18000 }, 5, 0), { remaining: 100 })
  assert.deepEqual(remainingQuota(undefined, 5), {})
})
