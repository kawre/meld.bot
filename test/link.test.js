// Adres i kod serwera: wpisane ręcznie, wklejone i z kodu QR.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import encodeQR from 'qr'

import decodeQR from 'qr/decode.js'
import { makeLink, readCode, readLink } from '../core/link.js'

/** Kod QR jako obraz, 4 piksele na pole. */
function draw(text) {
  const rows = encodeQR(text, 'raw')
  const side = rows.length * 4
  const data = new Uint8Array(side * side * 4).fill(255)
  for (let i = 0; i < side * side; i++) {
    if (rows[Math.floor(i / side / 4)][Math.floor((i % side) / 4)]) data.fill(0, i * 4, i * 4 + 3)
  }
  return { width: side, height: side, data }
}

test('kod QR przenosi adres i kod bez zmian, też ze znakami specjalnymi', () => {
  const code = 'zażółć +&#%=/ gęślą'
  const link = makeLink('https://czat.example.pl', code)
  assert.deepEqual(readLink(decodeQR(draw(link))), { origins: ['https://czat.example.pl'], code })
})

test('zwykły adres nie ma kodu', () => {
  assert.equal(readCode(''), '')
  assert.equal(readCode('#inne=1'), '')
  assert.deepEqual(readLink('  czat.example.pl/sciezka '), { origins: ['https://czat.example.pl'], code: '' })
})

test('bez podanego protokołu sieć Tailscale sprawdzamy też po HTTP', () => {
  assert.deepEqual(readLink('100.64.0.1:5173').origins, ['https://100.64.0.1:5173', 'http://100.64.0.1:5173'])
  assert.deepEqual(readLink('dom.siec.ts.net').origins, ['https://dom.siec.ts.net', 'http://dom.siec.ts.net'])
  assert.deepEqual(readLink('http://100.64.0.1:5173').origins, ['http://100.64.0.1:5173'])
})

test('kod nigdy nie pójdzie jawnie przez zwykłą sieć', () => {
  for (const address of ['http://192.168.1.9', 'http://czat.example.pl', 'http://100.128.0.1', 'http://ts.net.example.pl']) {
    assert.throws(() => readLink(address), /HTTPS/)
  }
  assert.deepEqual(readLink('192.168.1.9').origins, ['https://192.168.1.9'])
})

test('nieprawidłowy adres to zrozumiały błąd', () => {
  for (const address of ['', '   ', null, 'a b', 'https://ja:haslo@czat.example.pl']) assert.throws(() => readLink(address), /adres serwera/)
})
