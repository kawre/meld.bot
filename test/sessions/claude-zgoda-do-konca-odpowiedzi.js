import assert from 'node:assert/strict'

const asked = []

export default {
  name: 'zgoda do końca odpowiedzi obejmuje też czekające pytania, ale nie następną odpowiedź',
  seen: 'Zadanie z wieloma poleceniami zasypywało użytkownika oknami.',
  accounts: {
    async claude({ type, behavior }, { state, wait, say, askPermission, end }) {
      if (type === 'prompt') {
        state.answers = []
        askPermission('pierwsze', '1')
        return askPermission('drugie', '2')
      }
      state.answers.push(behavior)
      if (state.answers.length === 2) return askPermission('trzecie', '3')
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
    app.ask('Zrób trzy rzeczy')
    await app.finished()
    assert.equal(app.screen.at(-1), 'allow, allow, allow')
    assert.deepEqual(asked, ['pierwsze'])
    app.ask('Jeszcze raz')
    await app.finished()
    assert.equal(app.screen.at(-1), 'deny, deny, deny')
    assert.deepEqual(asked, ['pierwsze', 'pierwsze', 'drugie', 'trzecie'])
  },
}
