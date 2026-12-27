// Server address and code: typed by hand, pasted and from a QR code.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import encodeQR from 'qr'

import decodeQR from 'qr/decode.js'
import { makeLink, readCode, readLink } from '../core/link.js'

/** A QR code as an image, 4 pixels per module. */
function draw(text) {
  const rows = encodeQR(text, 'raw')
  const side = rows.length * 4
  const data = new Uint8Array(side * side * 4).fill(255)
  for (let i = 0; i < side * side; i++) {
    if (rows[Math.floor(i / side / 4)][Math.floor((i % side) / 4)]) data.fill(0, i * 4, i * 4 + 3)
  }
  return { width: side, height: side, data }
}

test('the QR code carries the address and code unchanged, special characters included', () => {
  const code = 'zażółć +&#%=/ gęślą'
  const link = makeLink('https://chat.example.pl', code)
  assert.deepEqual(readLink(decodeQR(draw(link))), { origins: ['https://chat.example.pl'], code })
})

test('a plain address has no code', () => {
  assert.equal(readCode(''), '')
  assert.equal(readCode('#other=1'), '')
  assert.deepEqual(readLink('  chat.example.pl/path '), { origins: ['https://chat.example.pl'], code: '' })
})

test('without a given protocol the Tailscale network is tried over HTTP too', () => {
  assert.deepEqual(readLink('100.64.0.1:5173').origins, ['https://100.64.0.1:5173', 'http://100.64.0.1:5173'])
  assert.deepEqual(readLink('home.net.ts.net').origins, ['https://home.net.ts.net', 'http://home.net.ts.net'])
  assert.deepEqual(readLink('http://100.64.0.1:5173').origins, ['http://100.64.0.1:5173'])
})

test('the code never crosses an ordinary network in the clear', () => {
  for (const address of ['http://192.168.1.9', 'http://chat.example.pl', 'http://100.128.0.1', 'http://100.64.example.com', 'http://ts.net.example.pl']) {
    assert.throws(() => readLink(address), /HTTPS/)
  }
  assert.deepEqual(readLink('192.168.1.9').origins, ['https://192.168.1.9'])
})

test('an invalid address is a clear error', () => {
  for (const address of ['', '   ', null, 'a b', 'https://me:pass@chat.example.pl']) assert.throws(() => readLink(address), /server address/)
})
