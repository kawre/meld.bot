// Files for the install command: only what the images are built from goes to the server.
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import { collect, pack } from '../docker/pack.js'

test('the server package has no settings, keys or anything not on the list', async (t) => {
  const root = mkdtempSync(path.join(os.tmpdir(), 'meldbot-test-'))
  t.after(() => rmSync(root, { recursive: true }))
  const put = (name) => {
    mkdirSync(path.dirname(path.join(root, name)), { recursive: true })
    writeFileSync(path.join(root, name), name)
  }
  const wanted = ['.dockerignore', 'compose.yaml', 'core/a.js', 'dist/index.html', 'docker/install.sh', ...['LICENSE', 'LICENSE.pdfium', 'dist/index.js', 'dist/pdfium.wasm', 'package.json'].map((name) => `node_modules/@embedpdf/pdfium/${name}`), 'node_modules/jpeg-js/index.js', 'node_modules/qr/index.js', 'package.json', 'providers/a.js', 'server/a.js', 'vault/a.js']
  const others = ['.env', 'data/meldbot.db', 'docker/node_modules/x.js', 'electron/main.js', 'node_modules/@embedpdf/pdfium/dist/index.js.map', 'node_modules/inne/index.js', 'release/a.zip', 'src/a.ts']
  for (const name of others) put(name)
  await assert.rejects(collect(root), /npm run build/)
  for (const name of wanted) put(name)

  const tar = pack(await collect(root))
  const names = []
  for (let at = 0; tar[at]; ) {
    const name = tar.toString('utf8', at, tar.indexOf(0, at))
    const size = parseInt(tar.toString('latin1', at + 124, at + 135), 8)
    assert.equal(tar.toString('utf8', at + 512, at + 512 + size), name)
    names.push(name)
    at += 512 + Math.ceil(size / 512) * 512
  }
  assert.deepEqual(names.sort(), wanted.sort())
})
