import assert from 'node:assert/strict'
import { globSync, readFileSync } from 'node:fs'
import { afterEach, test } from 'node:test'
import { fromServer, onLanguage, pickLanguage, setLanguage, t } from '../src/i18n/index.ts'
import { server, ui } from '../src/i18n/pl.ts'

const root = `${import.meta.dirname}/../`
const read = (pattern) => globSync(pattern, { cwd: root, exclude: (name) => /node_modules/.test(name) })
  .map((file) => [file.replaceAll('\\', '/'), readFileSync(root + file, 'utf8')])

afterEach(() => setLanguage('en'))

test('the first known language of the device wins, and a choice beats the device', () => {
  assert.equal(pickLanguage('system', ['de-DE', 'pl-PL', 'en-US']), 'pl')
  assert.equal(pickLanguage('system', ['de-DE']), 'en')
  assert.equal(pickLanguage('en', ['pl-PL']), 'en')
  assert.equal(pickLanguage('xx', ['pl']), 'pl')
})

test('a text follows the language, with values in their places', () => {
  let changes = 0
  const stop = onLanguage(() => changes++)
  assert.equal(t('Remove file {name}', { name: 'a.txt' }), 'Remove file a.txt')
  setLanguage('pl')
  setLanguage('pl')
  assert.equal(t('Remove file {name}', { name: 'a.txt' }), 'Usuń plik a.txt')
  assert.equal(changes, 1)
  stop()
})

test('a message from the server is translated, and an unknown one stays as it is', () => {
  assert.equal(fromServer('Invalid settings.'), 'Invalid settings.')
  setLanguage('pl')
  assert.equal(fromServer('Invalid settings.'), 'Nieprawidłowe ustawienia.')
  assert.equal(fromServer('ChatGPT stopped working. Try again.'), 'ChatGPT przestało działać. Ponów.')
  assert.equal(fromServer('Quota exceeded for model x'), 'Quota exceeded for model x')
})

test('translations have the same values as the English text', () => {
  const values = (text) => [...text.matchAll(/\{\w+\}/g)].map(String).sort()
  for (const [text, translated] of Object.entries({ ...server, ...ui })) {
    assert.ok(translated.trim(), text)
    assert.deepEqual(values(translated), values(text), text)
  }
})

test('every error the user can see has a translation', () => {
  setLanguage('pl')
  let count = 0
  for (const [file, code] of read('{core,providers,server,vault}/*.js')) {
    // These print to the terminal of whoever starts the server, always in English.
    if (['server/code.js', 'server/index.js', 'server/phone.js'].includes(file)) continue
    for (const line of code.split('\n')) {
      if (!/Error\(|invalid\(|changed\(/.test(line)) continue
      for (const [, , literal] of line.matchAll(/(['`"])((?:(?!\1)[^\\]|\\.)*)\1/g)) {
        if (!/^[A-Z$].* .*[.!?]$/.test(literal)) continue
        const text = literal.replace(/\\(.)/g, '$1').replace(/\$\{[^}]*\}/g, 'X')
        // `changed()` gets the beginning of a sentence; the whole one is checked by its callers' tests.
        if (text.startsWith('X changed on another device')) continue
        count++
        assert.notEqual(fromServer(text), text, `${file}: "${text}" is missing from src/i18n/pl.ts`)
      }
    }
  }
  assert.ok(count > 30, `found only ${count} messages, so the pattern no longer fits the code`)
})

test('Polish is only in its catalog', () => {
  for (const [file, code] of read('{core,providers,server,vault,electron,docker,src,mobile/src}/**/*.{js,cjs,ts,tsx,css,sh}')) {
    if (file === 'src/i18n/pl.ts') continue
    assert.doesNotMatch(code, /[ąćęłńóśźż„]/i, file)
  }
})
