import assert from 'node:assert/strict'

const asked = []

export default {
  name: 'permission until the reply ends also covers waiting requests, but not the next reply',
  seen: 'A task with many commands flooded the user with dialogs.',
  accounts: {
    async claude({ type, behavior }, { state, wait, say, askPermission, end }) {
      if (type === 'prompt') {
        state.answers = []
        askPermission('first', '1')
        return askPermission('second', '2')
      }
      state.answers.push(behavior)
      if (state.answers.length === 2) return askPermission('third', '3')
      if (state.answers.length < 3) return
      say(state.answers.join(', '))
      end('')
    },
  },
  async permission({ detail }) {
    asked.push(detail)
    await new Promise((resolve) => setTimeout(resolve, 30))
    return asked.length === 1 ? 'all' : false
  },
  async play(app) {
    app.ask('Do three things')
    await app.finished()
    assert.equal(app.screen.at(-1), 'allow, allow, allow')
    assert.deepEqual(asked, ['first'])
    app.ask('Once more')
    await app.finished()
    assert.equal(app.screen.at(-1), 'deny, deny, deny')
    assert.deepEqual(asked, ['first', 'first', 'second', 'third'])
  },
}
