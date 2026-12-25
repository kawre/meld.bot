import assert from 'node:assert/strict'

const asked = []

export default {
  name: 'a command starts only after permission, and the request shows all of it',
  seen: 'Claude Code considers some commands safe by itself and runs them without asking; the "ask" rule prevents that.',
  accounts: {
    claude({ type, behavior, updatedInput }, { say, search, found, askPermission, end }) {
      if (type === 'prompt') {
        const { permissions } = JSON.parse(process.argv[process.argv.indexOf('--settings') + 1])
        const tools = process.argv[process.argv.indexOf('--tools') + 1].split(',')
        if (!permissions.ask.includes(tools.at(-1))) return end('The command ran without asking.')
        say('Checking the files.')
        search('p')
        return askPermission('Get-ChildItem | Measure-Object')
      }
      found('p')
      say(behavior === 'allow' ? 'Ran: ' + updatedInput.command : 'No permission.')
      end('')
    },
  },
  async permission(tool) {
    asked.push(tool)
    return 'once'
  },
  async play(app) {
    app.ask('How many files do I have?')
    await app.finished()
    assert.deepEqual(asked, [{ title: 'Claude: PowerShell', detail: 'Get-ChildItem | Measure-Object', chat: 'chat' }])
    assert.deepEqual(app.screen, ['> How many files do I have?', '~ Checking the files.', 'Ran: Get-ChildItem | Measure-Object'])
  },
}
