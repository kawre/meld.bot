import assert from 'node:assert/strict'

export default {
  name: 'a follow-up sent before the account connects is not lost',
  seen: 'The first start of a program takes a few seconds, and the user has time to add something.',
  accounts: {
    chatgpt({ type, id, text }, { say, heard, end }) {
      if (type === 'prompt') return
      heard(id)
      say('Including: ' + text)
      end()
    },
  },
  async play(app) {
    app.ask('Make a plan')
    app.steer('for the weekend')
    await app.finished()
    assert.deepEqual(app.screen, ['> Make a plan', '> for the weekend', 'Including: for the weekend'])
  },
}
