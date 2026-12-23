import assert from 'node:assert/strict'

export default {
  name: 'progress notes are recognized even when the model does not mark them',
  seen: 'The codex 0.179.0 schema: older models do not give "phase", so it cannot be relied on.',
  accounts: {
    chatgpt(event, { say, search, end, print }) {
      print('a warning that is not JSON')
      say('Checking the documentation.')
      search()
      say('Looking for an example.', 'commentary')
      search()
      say('Done.')
      end()
    },
  },
  async play(app) {
    app.ask('How does it work?')
    await app.finished()
    assert.deepEqual(app.screen, ['> How does it work?', '~ Checking the documentation.', '~ Looking for an example.', 'Done.'])
  },
}
