import assert from 'node:assert/strict'
import { afterEach, test } from 'node:test'
import { setLanguage } from '../src/i18n/index.ts'
import { exhausted, remainingQuota, untilReset } from '../src/lib/quota.ts'

afterEach(() => setLanguage('en'))

test('remaining quota comes with the time left until each window resets', () => {
  assert.deepEqual(remainingQuota({ used: 20, resetsAt: 9000 }, 5, 0), { remaining: 80, timeLeft: 50, minutesLeft: 150 })
  assert.deepEqual(remainingQuota({ used: 70, resetsAt: 151200 }, 168, 0), { remaining: 30, timeLeft: 25, minutesLeft: 2520 })
  assert.deepEqual(remainingQuota({ used: 0, resetsAt: 18000 }, 5, 0), { remaining: 100, timeLeft: 100, minutesLeft: 300 })
  assert.deepEqual(remainingQuota({ used: 0, resetsAt: 18030 }, 5, 0), { remaining: 100, timeLeft: 100, minutesLeft: 301 })
  assert.deepEqual(remainingQuota({ used: 100, resetsAt: 10 }, 5, 0), { remaining: 0, timeLeft: 0, minutesLeft: 1 })
})

test('without a reset ahead only the remaining quota is known', () => {
  assert.deepEqual(remainingQuota({ used: 0 }, 5, 0), { remaining: 100 })
  assert.deepEqual(remainingQuota({ used: 100, resetsAt: 10 }, 5, 10000), { remaining: 0 })
  assert.deepEqual(remainingQuota(undefined, 5), {})
})

test('a subscription is used up when the provider refuses or a window is full', () => {
  assert.equal(exhausted({ fiveHour: { used: 99 }, weekly: { used: 0 } }), false)
  assert.equal(exhausted({ fiveHour: { used: 100 } }), true)
  assert.equal(exhausted({ weekly: { used: 104 } }), true)
  assert.equal(exhausted({ rejected: true }), true)
  assert.equal(exhausted(null), false)
  assert.equal(exhausted(undefined), false)
})

test('the time until reset is short and follows the language', () => {
  assert.equal(untilReset(1), '1 min')
  assert.equal(untilReset(60), '1 h')
  assert.equal(untilReset(150), '2 h 30 min')
  assert.equal(untilReset(1440), '1 d')
  assert.equal(untilReset(4 * 1440 + 185), '4 d 3 h')
  setLanguage('pl')
  assert.equal(untilReset(150), '2 godz. 30 min')
  assert.equal(untilReset(4 * 1440 + 185), '4 d 3 godz.')
})
