import assert from 'node:assert/strict'

export default {
  name: 'a refusal stops the command, and each next one asks again',
  seen: 'codex 0.179.0, 2026-12-22: after permission for a program with a terminal it typed further commands into it without asking.',
  accounts: {
    chatgpt({ type, decision }, { state, say, askPermission, end }) {
      if (type === 'prompt') return askPermission('Remove-Item notes.txt')
      const off = process.argv.filter((_, index, all) => all[index - 1] === '--disable')
      const { approvalPolicy, approvalsReviewer, sandbox } = state.options
      say([decision, approvalPolicy, approvalsReviewer, sandbox, off.includes('unified_exec_tty') ? 'no terminal' : 'TERMINAL'].join(', '))
      end()
    },
  },
  async permission({ title, detail }) {
    assert.equal(title, 'ChatGPT: command')
    assert.match(detail, /Remove-Item notes\.txt/)
    return false
  },
  async play(app) {
    app.ask('Delete the notes')
    await app.finished()
    assert.equal(app.screen.at(-1), 'decline, untrusted, user, read-only, no terminal')
  },
}
