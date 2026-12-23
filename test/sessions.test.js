// Replays known problematic sessions from the sessions/ folder and checks whether the app copes with them.
import assert from 'node:assert/strict'
import { readdirSync } from 'node:fs'
import path from 'node:path'
import { test } from 'node:test'
import { pathToFileURL } from 'node:url'
import { openStage } from './sessions/stage.js'

const folder = path.join(import.meta.dirname, 'sessions')

for (const file of readdirSync(folder).filter((name) => name !== 'stage.js').sort()) {
  const { default: scenario } = await import(pathToFileURL(path.join(folder, file)))
  // A hang is a failure too, so every session has a time limit.
  test(`session ${path.basename(file, '.js')}: ${scenario.name}`, { timeout: 15_000 }, async (t) => {
    assert.ok(scenario.seen, 'describe where this scenario came from')
    const { app, check } = await openStage(t, scenario)
    await scenario.play(app)
    check()
  })
}
