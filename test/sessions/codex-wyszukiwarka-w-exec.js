import assert from 'node:assert/strict'

export default {
  name: 'wyszukiwarka działa, a terminal i sterowanie komputerem pozostają wyłączone',
  seen: 'codex 0.179.0, 2026-12-22: wyszukiwarka przeniosła się do „exec” i z wyłączonym code_mode_host odpowiadała „code-mode host is disabled”.',
  accounts: {
    chatgpt(event, { say, search, end }) {
      const off = process.argv.filter((_, index, all) => all[index - 1] === '--disable')
      if (!off.includes('code_mode_host')) search()
      say(off.includes('code_mode_host') ? 'Wyszukiwarka jest niedostępna.' : 'Node.js 26. Wyłączone: ' + off.filter((name) => /unified_exec_tty|view_image|computer_use/.test(name)).join(', '))
      end()
    },
  },
  async play(app) {
    app.ask('Jaka jest wersja Node.js?')
    await app.finished()
    assert.equal(app.screen.at(-1), 'Node.js 26. Wyłączone: unified_exec_tty, view_image, computer_use')
  },
}
