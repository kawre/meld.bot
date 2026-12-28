// Checks a server installed in containers, for .github/workflows/server.yml. It talks to it the way a device does.
// usage: MELDBOT_PASSWORD=… node scripts/check_server.js before|code|after
import assert from 'node:assert/strict'
import { hostname } from 'node:os'

const SERVER = 'http://127.0.0.1:5173/api'
const headers = { authorization: `Bearer ${encodeURIComponent(process.env.MELDBOT_PASSWORD ?? '')}`, 'content-type': 'application/json' }
const CHAT = 'install-check'
const QUESTION = 'Does this chat survive the update?'
const WORKFLOW = `from meldbot import *

@step(title="Where", after=start)
def where(input):
    return sh("cat; echo; whoami; hostname; ls -d /home/agents /data 2>/dev/null; true", input)
`

async function get(name) {
  const response = await fetch(`${SERVER}/${name}`, { headers })
  assert.equal(response.status, 200, `${name}: ${response.status}`)
  return response.json()
}
async function post(name, body) {
  const response = await fetch(`${SERVER}/${name}`, { method: 'POST', headers, body: JSON.stringify(body) })
  const answer = await response.json()
  assert.ok(response.ok, `${name}: ${response.status} ${answer.error}`)
  return answer
}
/** Everything a new device gets when it connects. */
async function snapshot() {
  const { body } = await fetch(`${SERVER}/events`, { headers })
  let text = ''
  for await (const chunk of body.pipeThrough(new TextDecoderStream())) {
    text += chunk
    const end = text.indexOf('\n\n')
    if (end >= 0) return JSON.parse(text.slice('data: '.length, end))
  }
  throw new Error('The server sent no chats.')
}

async function survived() {
  const { chats } = await snapshot()
  assert.equal(chats.find(({ id }) => id === CHAT)?.messages[0].text, QUESTION, 'the chat did not survive the update')
  console.log('The chat survived the update.')
}
async function reads() {
  const { makePdf } = await import('../test/pdfs.js')
  const { pages } = await post('read-pdf', { data: Buffer.from(makePdf(['One', 'Two'])).toString('base64') })
  assert.equal(pages, 2)
  console.log('The server reads a PDF.')
}
/** A script step works on the agents' computer, and not next to the accounts and the chats. */
async function scripts(id) {
  await post('workflow-create', { id, name: 'Install check' })
  await post('workflow-write', { id, files: { 'main.py': WORKFLOW } })
  const run = `${id}-run`
  await post('workflow-run', { id, run, input: 'hello' })
  for (let left = 60; ; left--) {
    const { state, result, steps } = (await snapshot()).runs.find((one) => one.id === run)
    if (state !== 'working') {
      assert.equal(state, 'done', steps.where.error)
      assert.equal(result, 'hello\nagent\ncomputer')
      break
    }
    assert.ok(left, 'the script did not finish')
    await new Promise((resolve) => setTimeout(resolve, 500))
  }
  console.log("A script step runs on the agents' computer.")
}

const steps = {
  async before() {
    // No account is signed in, so the reply is an error, but the question is saved.
    await post('send', { chat: CHAT, agent: 'meldbot', message: { id: 'question', text: QUESTION } })
    const { chats } = await snapshot()
    assert.ok(chats.some(({ id }) => id === CHAT), 'the chat was not saved')
  },
  /** New code in the containers of the latest release, which may lack some of them. */
  async code() {
    await survived()
    await reads()
    await scripts('check-code')
  },
  async after() {
    await survived()
    await reads()
    await scripts('check-full')

    const { name, vault, safe } = await get('status')
    assert.equal(name, hostname(), 'the server does not introduce itself with the name of its computer')
    assert.equal(vault, 'apart', 'the vault is not in a container of its own')
    assert.equal(safe, true, 'the server does not let devices allow anything')
    const VALUE = 'made-up-token-for-the-install-check'
    const { rev } = await get('tokens')
    await post('token-save', { rev, name: 'Check', hosts: ['api.github.com'], agents: ['meldbot'], reveal: false, value: VALUE })
    const shown = JSON.stringify(await get('tokens'))
    assert.ok(shown.includes('"Check"'), 'the token was not saved')
    assert.ok(!shown.includes(VALUE), 'the token came back to the device')
    console.log('The vault saves a token and does not give it back.')

    const apps = await get('apps')
    assert.deepEqual([apps.state, apps.key, apps.apps], ['on', false, []], 'the vault does not answer for connected apps')
    console.log('The vault answers for connected apps.')
  },
}
await steps[process.argv[2]]()
