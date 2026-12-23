import assert from 'node:assert/strict'

export default {
  name: 'search works, while the terminal and computer control stay off',
  seen: 'codex 0.179.0, 2026-12-22: search moved to "exec" and, with code_mode_host off, answered "code-mode host is disabled".',
  accounts: {
    chatgpt(event, { say, search, end }) {
      const off = process.argv.filter((_, index, all) => all[index - 1] === '--disable')
      if (!off.includes('code_mode_host')) search()
      say(off.includes('code_mode_host') ? 'Search is unavailable.' : 'Node.js 26. Disabled: ' + off.filter((name) => /unified_exec_tty|view_image|computer_use/.test(name)).join(', '))
      end()
    },
  },
  async play(app) {
    app.ask('What is the Node.js version?')
    await app.finished()
    assert.equal(app.screen.at(-1), 'Node.js 26. Disabled: unified_exec_tty, view_image, computer_use')
  },
}
