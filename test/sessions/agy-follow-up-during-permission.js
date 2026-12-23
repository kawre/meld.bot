import assert from 'node:assert/strict'

export default {
  name: 'a follow-up closes the permission dialog and runs nothing',
  seen: 'The ACP protocol requires a "cancelled" answer to pending requests; without it the agent waits forever.',
  accounts: {
    antigravity({ type, n, outcome, text }, { state, end, say, askPermission }) {
      if (type === 'permission') state.outcome = outcome.outcome
      if (type === 'permission' || type === 'cancel') {
        state[type] = true
        if (state.permission && state.cancel) state.end('cancelled')
        return
      }
      state.end = end
      if (n === 1) {
        say('Deleting the file.')
        return askPermission()
      }
      say('Permission: ' + state.outcome + '. ' + text, '2')
      end()
    },
  },
  permission: (_, signal) => new Promise((resolve) => signal.addEventListener('abort', () => resolve('all'))),
  async play(app) {
    app.ask('Clean up')
    await app.sees('Deleting the file.')
    app.steer('Delete nothing')
    await app.finished()
    assert.equal(app.screen.at(-1), 'Permission: cancelled. Delete nothing')
  },
}
