import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { test } from 'node:test'

const root = path.join(import.meta.dirname, '..')
const IMPORT = /^\s*(?:import|export)\s+(?!type\b)(?:[^'"]*?\sfrom\s+)?['"]([^'"]+)['"]/gm
const importsOf = (file) => [...readFileSync(file, 'utf8').matchAll(IMPORT)].map(([, name]) => name)

test('nothing the interface takes from core reaches for Node', () => {
  const sources = readdirSync(path.join(root, 'src'), { recursive: true })
    .filter((name) => /\.tsx?$/.test(name))
    .map((name) => path.join(root, 'src', name))
  const waiting = sources.flatMap((file) => importsOf(file)
    .filter((name) => /^(?:\.\.\/)+core\//.test(name))
    .map((name) => ({ file: path.resolve(path.dirname(file), name), trail: [path.relative(root, file)] })))
  assert.ok(waiting.length > 0)
  const seen = new Set()
  for (const { file, trail } of waiting) {
    if (seen.has(file)) continue
    seen.add(file)
    const here = [...trail, path.relative(root, file)]
    for (const name of importsOf(file)) {
      assert.ok(!name.startsWith('node:'), `${[...here, name].join(' -> ')} does not work in a browser`)
      if (name.startsWith('.')) waiting.push({ file: path.resolve(path.dirname(file), name), trail: here })
    }
  }
})
