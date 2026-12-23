import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { globSync } from 'node:fs'
import { test } from 'node:test'

// No other test loads these files, and a broken preload only shows as an empty window.
test('every script of the desktop app compiles', () => {
  const files = globSync('electron/*.{js,cjs}', { cwd: `${import.meta.dirname}/..` })
  assert.ok(files.length > 5)
  for (const file of files) {
    const { status, stderr } = spawnSync(process.execPath, ['--check', file], { cwd: `${import.meta.dirname}/..`, encoding: 'utf8' })
    assert.equal(status, 0, stderr)
  }
})
