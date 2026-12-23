import assert from 'node:assert/strict'

export default {
  name: "a follow-up reaches the team and the summary even though one member's account crashed",
  seen: 'Three accounts work at once and one stops working in the middle of its task.',
  agent: 'meldbot',
  team: { luna: 'chatgpt', byte: 'antigravity' },
  accounts: {
    claude({ text }, { say, end }) {
      const plan = { message: 'Handing this to Byte and Luna.', tasks: [{ agent: 'byte', task: 'code' }, { agent: 'luna', task: 'text' }] }
      say(text.includes("The team's results")
        ? 'Summary; in English: ' + text.includes('In English, please') + '; crash: ' + text.includes('stopped working')
        : JSON.stringify(plan))
      end('')
    },
    chatgpt({ type, id, text }, { say, search, heard, end }) {
      if (type === 'prompt') return say('Looking for rhymes.', 'commentary')
      heard(id)
      say("Luna's result, " + (text.includes('In English, please') ? 'in English' : 'in Polish'), 'final_answer')
      end()
    },
    antigravity: (event, { die }) => die(),
  },
  async play(app) {
    app.ask('Make a page together')
    await app.sees('Looking for rhymes.')
    await app.sees('stopped working')
    app.steer('In English, please')
    await app.finished()
    assert.deepEqual(app.screen, [
      '> Make a page together', '~ Handing this to Byte and Luna.', '[byte: failed, luna: done]', '> In English, please',
      'Summary; in English: true; crash: true',
    ])
    const { team } = app.messages.find((message) => message.team)
    assert.deepEqual(team[1].notes, ['Looking for rhymes.'])
    assert.equal(team[1].text, "Luna's result, in English")
  },
}
