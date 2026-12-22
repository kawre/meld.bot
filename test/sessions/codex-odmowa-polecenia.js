import assert from 'node:assert/strict'

export default {
  name: 'odmowa zatrzymuje polecenie, a każde następne znowu pyta',
  seen: 'codex 0.179.0, 2026-12-22: po zgodzie na program z terminalem wpisywał do niego kolejne polecenia już bez pytania.',
  accounts: {
    chatgpt({ type, decision }, { state, say, askPermission, end }) {
      if (type === 'prompt') return askPermission('Remove-Item notatki.txt')
      const off = process.argv.filter((_, index, all) => all[index - 1] === '--disable')
      const { approvalPolicy, approvalsReviewer, sandbox } = state.options
      say([decision, approvalPolicy, approvalsReviewer, sandbox, off.includes('unified_exec_tty') ? 'bez terminala' : 'TERMINAL'].join(', '))
      end()
    },
  },
  async permission({ title, detail }) {
    assert.equal(title, 'ChatGPT: polecenie')
    assert.match(detail, /Remove-Item notatki\.txt/)
    return false
  },
  async play(app) {
    app.ask('Usuń notatki')
    await app.finished()
    assert.equal(app.screen.at(-1), 'decline, untrusted, user, read-only, bez terminala')
  },
}
