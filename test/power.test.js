import assert from 'node:assert/strict'
import { test } from 'node:test'
import { setTimeout as wait } from 'node:timers/promises'
import { createPower } from '../docker/computer/power.js'

function machines() {
  const log = []
  let alive = false
  return {
    log,
    crash: () => (alive = false),
    start: async () => {
      log.push('start')
      alive = true
      return { alive: () => alive, stop: async () => void log.push('stop') }
    },
  }
}

test('the browser starts once, stays while it is used, and goes to sleep later', async () => {
  const { log, start } = machines()
  const power = createPower({ start, idle: 30, onSleep: () => log.push('forget') })
  const agent = power.hold()
  const viewer = power.hold()
  await Promise.all([power.wake(), power.wake()])
  assert.deepEqual(log, ['start'])
  agent()
  agent()
  await wait(80)
  assert.equal(power.awake(), true)
  viewer()
  await wait(80)
  assert.deepEqual(log, ['start', 'forget', 'stop'])
  assert.equal(power.awake(), false)
  await power.wake()
  assert.equal(log.at(-1), 'start')
  assert.equal(await power.off(), true)
  assert.equal(await power.off(), false)
})

test('a browser that crashed starts again', async () => {
  const { log, start, crash } = machines()
  const power = createPower({ start, idle: 1000 })
  await power.wake()
  crash()
  await power.wake()
  assert.deepEqual(log, ['start', 'stop', 'start'])
})
