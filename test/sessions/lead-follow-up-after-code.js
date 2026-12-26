import assert from 'node:assert/strict'

export default {
  name: "the end of the lead's reply survives a follow-up, also when it looks like the start of a plan",
  seen: 'Protects against losing the closing backtick, held back because a plan may start with one.',
  agent: 'meldbot',
  team: { luna: 'claude' },
  accounts: {
    claude({ type, id, text }, { print, say, heard, end }) {
      if (type === 'prompt') {
        say('Run `npm test`')
        return print({ type: 'system', subtype: 'init' })
      }
      end('')
      heard(id)
      say('Reply to: ' + text)
      end('')
    },
  },
  async play(app) {
    app.ask('How do I test it?')
    while (!app.turn.accepted) await app.sees('')
    await new Promise((resolve) => setTimeout(resolve, 300))
    app.steer('And then?')
    await app.finished()
    assert.deepEqual(app.screen, ['> How do I test it?', 'Run `npm test`', '> And then?', 'Reply to: And then?'])
  },
}
