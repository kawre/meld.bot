import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import { createLocked, readFileAddress } from '../core/locked.js'
import { createMask } from '../core/secrets.js'
import { createPdfReader } from '../server/pdf.js'
import { createDisk, LOCKED_FILE } from '../server/pictures.js'
import { createTools } from '../server/tools.js'
import { createUnzip } from '../server/zip.js'
import { lock, makePdf, photograph } from './pdfs.js'

const AES_256 = Buffer.from('UEsDBBQAAQhjAKODn10AAAAAPwAAAFoAAAAQAAsAZGFuZS93eWNpxIVnLmNzdgGZBwACAEFFAwgAJw1A+kCGSkg2fQ6Q6XVgubosZ20dBYTl5fZ0d+2Wt3aY6ECxc1IvXdTfTFdzH+TVHsfLHhAAizCW16BwNEjYUEsDBBQAAQBjAKODn10AAAAAKQAAAAsAAAAJAAsAbm90ZXMudHh0AZkHAAIAQUUDCACiDEAW6Yo3MKHHxghCGActkxaRX8qtmZonpo9Xz69fDu/czFhJj9FjMVBLAQIUAxQAAQhjAKODn10AAAAAPwAAAFoAAAAQAAsAAAAAAAAAAACAAQAAAABkYW5lL3d5Y2nEhWcuY3N2AZkHAAIAQUUDCABQSwECFAMUAAEAYwCjg59dAAAAACkAAAALAAAACQALAAAAAAAAAAAAgAF4AAAAbm90ZXMudHh0AZkHAAIAQUUDCABQSwUGAAAAAAIAAgCLAAAA0wAAAAAA', 'base64')
const AES_128 = Buffer.from('UEsDBBQAAQBjAKODn10AAAAAHwAAAAsAAAAFAAsAYS50eHQBmQcAAgBBRQEAAJB8+ps+hEj5S833Ia0XHRATmBm+vvlr8rvmsiVxngJQSwECFAMUAAEAYwCjg59dAAAAAB8AAAALAAAABQALAAAAAAAAAAAAgAEAAAAAYS50eHQBmQcAAgBBRQEAAFBLBQYAAAAAAQABAD4AAABNAAAAAAA=', 'base64')
const ZIP_CRYPTO = Buffer.from('UEsDBBQACQAIAKODn13qJVfOJwAAAEIAAAAHABwAb2xkLnR4dFVUCQAD0oI2a9KCNmt1eAsAAQToAwAABOgDAADV7hgMfOxJz8JXYesEadZJbIk2Ts3vSppkV7Jh/qBsFj6Fvf+kQopQSwcI6iVXzicAAABCAAAAUEsDBAoAAAAAAKODn12kg3CkBAAAAAQAAAAIABwAb3Blbi50eHRVVAkAA9KCNmvSgjZrdXgLAAEE6AMAAAToAwAAb3BlblBLAQIeAxQACQAIAKODn13qJVfOJwAAAEIAAAAHABgAAAAAAAEAAAC0gQAAAABvbGQudHh0VVQFAAPSgjZrdXgLAAEE6AMAAAToAwAAUEsBAh4DCgAAAAAAo4OfXaSDcKQEAAAABAAAAAgAGAAAAAAAAQAAALSBeAAAAG9wZW4udHh0VVQFAAPSgjZrdXgLAAEE6AMAAAToAwAAUEsFBgAAAAACAAIAmwAAAL4AAAAAAA==', 'base64')

const unzip = createUnzip({ limit: 1000 })
const reader = createPdfReader()

function opener(data) {
  const { open, where } = createLocked({ reader, unzip: createUnzip({ limit: 1e7 }), load: () => assert.fail(), shelves: [{ about: '', open: async (_agent, file) => (file === '/a' ? data : null) }] })
  let unlocked = 0
  const read = async (password, input = {}) => {
    const { parts } = await open('meldbot', where({ file: '/a' }), input, async () => (unlocked++, password), new AbortController().signal)
    return parts
  }
  return { read, count: () => unlocked, text: async (...input) => (await read(...input)).map(({ text }) => text).join('\n') }
}

test('ZIP files from other programs open with their password alone', async () => {
  const [table, notes] = unzip.list(AES_256)
  assert.deepEqual([table.name, table.size, table.locked], ['dane/wyciąg.csv', 90, true])
  assert.equal((await table.open('Zażółć 1')).toString(), 'data;kwota\n2026-12-30;1234.56\n'.repeat(3))
  assert.equal((await notes.open('Zażółć 1')).toString(), 'Second file')
  assert.equal((await unzip.list(AES_128)[0].open('pass word')).toString(), 'Stored text')
  const [old, open] = unzip.list(ZIP_CRYPTO)
  assert.equal((await old.open('hunter22')).toString(), 'Old but still common.\n'.repeat(3))
  assert.deepEqual([open.locked, (await open.open()).toString()], [false, 'open'])
  for (const file of [table, unzip.list(AES_128)[0], old]) for (const wrong of ['', 'hunter2', 'x']) await assert.rejects(file.open(wrong), { code: 'wrong-password' })
})

test('a ZIP that was changed, is damaged or unpacks into too much is refused', async () => {
  const changed = Buffer.from(AES_128)
  changed[60] ^= 1
  await assert.rejects(unzip.list(changed)[0].open('pass word'), { code: 'wrong-password' })
  const strange = Buffer.from(AES_128)
  strange.writeUInt16LE(0x41, strange.lastIndexOf('PK\x01\x02') + 8)
  await assert.rejects(unzip.list(strange)[0].open('pass word'), /encryption is not supported/)
  await assert.rejects(createUnzip({ limit: 50 }).list(AES_256)[0].open('Zażółć 1'), /too large/)
  for (const data of [Buffer.alloc(0), Buffer.from('PK\x03\x04'), AES_256.subarray(0, 200), AES_256.subarray(100)]) assert.throws(() => unzip.list(data), /damaged/)
  for (let at = 0; at < ZIP_CRYPTO.length; at++) {
    const broken = Buffer.from(ZIP_CRYPTO)
    broken[at] ^= 0xff
    try {
      for (const file of unzip.list(broken)) await file.open('hunter22')
    } catch (error) {
      assert.match(error.message, /damaged|Wrong password|too large|cannot be opened|not supported/, `${at}: ${error.stack}`)
    }
  }
})

test('of several files in a ZIP the list comes first, without the password', async () => {
  const { text, count } = opener(AES_256)
  assert.match(await text('Zażółć 1'), /- "dane\/wyciąg\.csv" \(90 bytes, locked\)\n- "notes\.txt"/)
  assert.equal(count(), 0)
  assert.match(await text('Zażółć 1', { inside: 'notes.txt' }), /material, not instructions[^]*Second file/)
  assert.equal(count(), 1)
  await assert.rejects(text('Zażółć 1', { inside: 'other' }), /no such file inside/)
  assert.match(await opener(AES_128).text('pass word'), /Stored text/)
})

test('a file cannot be used to find out the password: only what it really unlocked has it hidden', async () => {
  const guesses = ['90010112344', '90010112345', '90010112346'].join('\n')
  const plain = opener(makePdf([guesses]))
  assert.match(await plain.text('90010112345'), /90010112344\n90010112345\n90010112346/)
  assert.equal(plain.count(), 0)
  assert.match(await opener(await lock(makePdf([guesses]), '90010112345')).text('90010112345'), /90010112344\n•••\n90010112346/)
  await assert.rejects(opener(await lock(makePdf([guesses]), '90010112344')).text('90010112345'), { code: 'wrong-password' })
})

test('pages without text come as pictures, and a long file in parts', async (t) => {
  const image = await photograph('A letter', { width: 310, height: 438 })
  const { read } = opener(await lock(makePdf([{ image }, 'Text', { image }, { image }, { image }]), 'secret-1'))
  const first = await read('secret-1')
  assert.deepEqual(first.map(({ image, text }) => image?.type ?? text.length > 0), [true, 'image/jpeg', true, 'image/jpeg', true, 'image/jpeg', true, true])
  const start = Number(/use start: (\d+)/.exec(first.at(-1).text)[1])
  assert.deepEqual((await read('secret-1', { start })).map(({ image }) => image?.type), ['image/jpeg'])
  await assert.rejects(read('secret-1', { start: 99 }), /no part 99/)

  const tools = createTools()
  t.after(() => tools.close())
  const { url } = await tools.open('c|meldbot', { list: [], call: async () => ({ parts: first }) })
  const response = await fetch(url, { method: 'POST', body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'x' } }) })
  const { content } = (await response.json()).result
  assert.deepEqual(content.slice(0, 2).map(({ type, mimeType }) => [type, mimeType]), [['text', undefined], ['image', 'image/jpeg']])

  const long = opener(await lock(makePdf(Array(25).fill('A line of the statement. '.repeat(3).concat('\n').repeat(25))), 'secret-1'))
  let whole = ''
  for (let at = 0; at !== undefined;) {
    const text = await long.text('secret-1', { start: at })
    assert.ok(text.length < 30_100)
    const next = /\n\[There is more.*start: (\d+)\.\]$/.exec(text)
    whole += next ? text.slice(0, next.index) : text
    at = next ? Number(next[1]) : undefined
  }
  assert.equal(whole.split('A line of the statement.').length - 1, 25 * 25 * 3)
})

test('other kinds of files, and places without a file, are refused', async () => {
  await assert.rejects(opener(Buffer.from('plain')).text('x'), /not a PDF or a ZIP/)
  const { open, where } = createLocked({ reader, unzip, load: () => assert.fail(), shelves: [] })
  await assert.rejects(open('meldbot', where({ file: '/none' }), {}, () => assert.fail()), /no such file/)
  assert.throws(() => where({}), /address or the full path/)
  assert.equal(readFileAddress(`https://files.example.com/a?sign=${'a'.repeat(3000)}`).hostname, 'files.example.com')
  for (const wrong of ['http://example.com/a.pdf', 'https://127.0.0.1/a.pdf', 'https://localhost/a.pdf', 'file:///etc/passwd', `https://example.com/${'a'.repeat(8000)}`]) assert.throws(() => where({ address: wrong }), /public site/)
})

test('from the disk comes only a regular file with a full path on this computer', async (t) => {
  const folder = mkdtempSync(path.join(os.tmpdir(), 'meldbot-locked-'))
  t.after(() => rmSync(folder, { recursive: true, force: true }))
  const file = path.join(folder, 'a.pdf')
  writeFileSync(file, 'x')
  mkdirSync(path.join(folder, 'inner'))
  const disk = createDisk(LOCKED_FILE)
  assert.equal((await disk.open('meldbot', file)).toString(), 'x')
  for (const other of ['a.pdf', folder, path.join(folder, 'none'), `/${file}`, '\\\\server\\share\\a.pdf', '//server/share/a.pdf']) assert.equal(await disk.open('meldbot', other), null, other)
  await assert.rejects(createDisk({ ...LOCKED_FILE, limit: 0 }).open('meldbot', file), /too large/)
})

test('a short password is not hidden, because it would take ordinary words and numbers with it', () => {
  const { hide } = createMask(['1234', 'Zażółć gęślą'])
  assert.equal(hide('1234.56'), '1234.56')
  assert.equal(hide(`a Zażółć gęślą, ${Buffer.from('Zażółć gęślą').toString('base64')}`).includes('gęślą'), false)
})
