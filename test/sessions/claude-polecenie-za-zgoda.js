import assert from 'node:assert/strict'

const asked = []

export default {
  name: 'polecenie rusza dopiero po zgodzie, a pytanie pokazuje je w całości',
  seen: 'Claude Code sam uznaje część poleceń za bezpieczne i uruchamia je bez pytania; reguła „ask” temu zapobiega.',
  accounts: {
    claude({ type, behavior, updatedInput }, { say, search, found, askPermission, end }) {
      if (type === 'prompt') {
        const { permissions } = JSON.parse(process.argv[process.argv.indexOf('--settings') + 1])
        const tools = process.argv[process.argv.indexOf('--tools') + 1].split(',')
        if (!permissions.ask.includes(tools.at(-1))) return end('Polecenie poszło bez pytania.')
        say('Sprawdzam pliki.')
        search('p')
        return askPermission('Get-ChildItem | Measure-Object')
      }
      found('p')
      say(behavior === 'allow' ? 'Uruchomione: ' + updatedInput.command : 'Bez zgody.')
      end('')
    },
  },
  async permission(tool) {
    asked.push(tool)
    return 'once'
  },
  async play(app) {
    app.ask('Ile mam plików?')
    await app.finished()
    assert.deepEqual(asked, [{ title: 'Claude: PowerShell', detail: 'Get-ChildItem | Measure-Object' }])
    assert.deepEqual(app.screen, ['> Ile mam plików?', '~ Sprawdzam pliki.', 'Uruchomione: Get-ChildItem | Measure-Object'])
  },
}
