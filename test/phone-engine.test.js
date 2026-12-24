import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { test } from 'node:test'

const root = new URL('../', import.meta.url)
const inside = (folder) => readdirSync(new URL(folder, root), { recursive: true })
  .map((file) => folder + String(file).replaceAll('\\', '/'))
  .filter((file) => /\.(ts|tsx|js)$/.test(file))

test('code loaded by the phone avoids array methods missing in Hermes', () => {
  const files = [...inside('mobile/src/'), ...inside('src/lib/'), 'core/flow.js', 'core/layout.js']
  const unsupported = files.filter((file) => /\.(toSorted|toReversed|toSpliced)\(/.test(readFileSync(new URL(file, root), 'utf8')))
  assert.deepEqual(unsupported, [])
})

test('the interface makes ids without crypto.randomUUID, which a page over plain HTTP does not have', () => {
  const files = [...inside('mobile/src/'), ...inside('src/')]
  const secureOnly = files.filter((file) => /crypto\.randomUUID\(/.test(readFileSync(new URL(file, root), 'utf8')))
  assert.deepEqual(secureOnly, [])
})
