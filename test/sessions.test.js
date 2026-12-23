// Odtwarza znane problematyczne sesje z folderu sessions/ i sprawdza, czy aplikacja sobie z nimi radzi.
import assert from 'node:assert/strict'
import { readdirSync } from 'node:fs'
import path from 'node:path'
import { test } from 'node:test'
import { pathToFileURL } from 'node:url'
import { openStage } from './sessions/stage.js'

const folder = path.join(import.meta.dirname, 'sessions')

for (const file of readdirSync(folder).filter((name) => name !== 'stage.js').sort()) {
  const { default: scenario } = await import(pathToFileURL(path.join(folder, file)))
  // Zawieszenie to też porażka, dlatego każda sesja ma limit czasu.
  test(`sesja ${path.basename(file, '.js')}: ${scenario.name}`, { timeout: 15_000 }, async (t) => {
    assert.ok(scenario.seen, 'opisz, skąd wziął się ten scenariusz')
    const { app, check } = await openStage(t, scenario)
    await scenario.play(app)
    check()
  })
}
