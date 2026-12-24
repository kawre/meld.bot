import assert from 'node:assert/strict'
import { test } from 'node:test'
import { appLogo } from '../src/lib/logos.ts'

function server(logo) {
  const asked = []
  return {
    asked,
    connection: {
      origin: 'http://server',
      password: '',
      fetch: async (url) => {
        asked.push(url)
        return Response.json({ logo })
      },
    },
  }
}

test('a logo is kept for each server apart', async () => {
  const home = server('data:image/png;base64,AA==')
  const vps = server('data:image/png;base64,BB==')
  assert.equal(await appLogo('gmail', home.connection), 'data:image/png;base64,AA==')
  assert.equal(await appLogo('gmail', vps.connection), 'data:image/png;base64,BB==')
  assert.equal(await appLogo('gmail', home.connection), 'data:image/png;base64,AA==')
  assert.deepEqual(home.asked, ['http://server/api/app-logo/gmail'])
  assert.equal(vps.asked.length, 1)
})

test('only a picture is taken, and a failed request is asked again', async () => {
  const other = server('https://example.com/logo.png')
  assert.equal(await appLogo('gmail', other.connection), '')
  assert.equal(await appLogo('gmail', other.connection), '')
  assert.equal(other.asked.length, 2)

  const good = server('data:image/png;base64,AA==')
  const send = good.connection.fetch
  good.connection.fetch = async () => {
    throw new Error('offline')
  }
  assert.equal(await appLogo('gmail', good.connection), '')
  good.connection.fetch = send
  assert.equal(await appLogo('gmail', good.connection), 'data:image/png;base64,AA==')
})
