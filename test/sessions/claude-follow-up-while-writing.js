import assert from 'node:assert/strict'

export default {
  name: 'a follow-up lets Claude finish the message it is writing',
  seen: 'Claude Code, 2026-12-26: priority "now" threw away a reply that was almost done.',
  accounts: {
    async claude({ type, id, priority, text }, { state, wait, print, say, heard, end }) {
      const event = (event) => print({ type: 'stream_event', parent_tool_use_id: null, event })
      if (type === 'prompt') {
        event({ type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } })
        print({ type: 'system', subtype: 'init' })
        while (!state.next) await wait(10)
        if (state.next.priority === 'now') return end('')
        event({ type: 'content_block_stop', index: 0 })
        say('The whole first reply.')
        end('The whole first reply.')
        heard(state.next.id)
        say('Reply to: ' + state.next.text)
        return end('')
      }
      state.next = { id, priority, text }
    },
  },
  async play(app) {
    app.ask('Tell me')
    while (!app.turn?.accepted) await app.sees('')
    await new Promise((resolve) => setTimeout(resolve, 500))
    app.steer('And more')
    await app.finished()
    assert.deepEqual(app.screen, ['> Tell me', 'The whole first reply.', '> And more', 'Reply to: And more'])
  },
}
