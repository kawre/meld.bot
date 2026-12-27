import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { isPlain } from '../core/plain.js'

test('every Unicode character is judged the same as with set notation', () => {
  const hidden = /[[\p{Cc}\p{Cf}\p{Zl}\p{Zp}\u115F\u1160\u2800\u3164\uFFA0]--[\n\r\t\u200C\u200D]]|\r(?!\n)/v
  const wrong = []
  for (let code = 0; code <= 0x10ffff; code++) {
    const sign = String.fromCodePoint(code)
    for (const text of [sign, `a${sign}b`, `${sign}\n`]) {
      if (isPlain(text) === hidden.test(text)) wrong.push(code.toString(16))
    }
  }
  assert.deepEqual(wrong, [])
})

test('line breaks and joiners are plain, a lone carriage return is not', () => {
  for (const text of ['a\nb', 'a\r\nb', 'a\tb', '👩\u200D💻', 'a\u200Cb']) assert.equal(isPlain(text), true)
  for (const text of ['a\rb', 'a\r', 'a\u202Eb', 'a\u200Bb', 'a\u0000b']) assert.equal(isPlain(text), false)
})

test('the phone app can compile the patterns', () => {
  assert.doesNotMatch(readFileSync(new URL('../core/plain.js', import.meta.url), 'utf8'), /\/[dgimsy]*v[dgimsy]*$/m)
})
