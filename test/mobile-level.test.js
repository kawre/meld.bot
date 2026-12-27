import assert from 'node:assert/strict'
import test from 'node:test'
import { levelOf } from '../mobile/src/level.ts'

test('dictation levels stay silent on empty buffers and scale with microphone energy', () => {
  const measure = (...samples) => levelOf(Int16Array.from(samples).buffer)
  assert.equal(measure(), 0)
  assert.equal(measure(0, 0), 0)
  assert.equal(measure(400, -400), measure(400))
  assert.ok(measure(100) < measure(2000))
  assert.equal(measure(-32768, 32767), 1)
})
