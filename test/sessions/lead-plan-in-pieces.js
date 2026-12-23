import assert from 'node:assert/strict'

export default {
  name: "the lead's plan split into pieces does not reach the screen",
  seen: 'Models write a sentence before the JSON despite being told not to, and agy delivers text a few characters at a time.',
  agent: 'meldbot',
  accounts: {
    antigravity({ n, text }, { say, end }) {
      const plan = 'Handing this to Luna.\n\n```json\n{"tasks":[{"agent":"luna","task":"slogan"}]}\n```'
      const answer = n === 1 ? plan : text.includes("The team's results") ? 'The whole thing' : "Luna's slogan"
      for (const piece of answer.match(/[^]{1,3}/g)) say(piece, String(n))
      end()
    },
  },
  async play(app) {
    app.ask('Come up with a slogan')
    await app.finished()
    assert.deepEqual(app.screen, ['> Come up with a slogan', '~ Handing this to Luna.', '[luna: done]', 'The whole thing'])
  },
}
