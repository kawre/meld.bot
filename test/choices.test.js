import assert from 'node:assert/strict'
import { test } from 'node:test'
import { ACCESS } from '../core/access.js'
import { readAnswer, readChoice, readSaved, SHOW_CHOICE, textOf } from '../core/choice.js'
import { setLanguage } from '../src/i18n/index.ts'
import { pendingOf } from '../src/lib/pending.ts'
import { reach } from '../core/control.js'
import { createTimeline } from '../core/timeline.js'
import { add, devices, link, pause, post, space, taskOf, until } from './flow-space.js'

const COLORS = { question: 'Which color?', options: [{ label: 'Blue', description: 'Calm', recommended: true }, { label: 'Red' }] }
const ask = (input = COLORS) => async (request, use) => (request.messages.at(-1).text === 'Ask' ? (await use('show_choice', input), '') : `heard ${request.messages.at(-1).text}`)
const chatOf = (hub, id = 'c') => hub.snapshot().chats.find((one) => one.id === id)
const cardOf = (hub, id) => chatOf(hub, id).messages.find(({ choice }) => choice)
const idle = async (hub, id = 'c') => {
  await until(() => !hub.working && !hub.snapshot().turns[id])
  await pause(10)
}

test('a choice from an agent is checked, and the refusal says what is wrong', () => {
  assert.deepEqual(readChoice({ question: '  Which\n color? ', options: [{ label: ' Blue ', description: '', html: '<b>' }, { label: 'Red', recommended: true }], script: 'x' }),
    { question: 'Which color?', kind: 'one', options: [{ label: 'Blue' }, { label: 'Red', recommended: true }] })
  assert.equal(readChoice({ ...COLORS, kind: 'many', other: true }).other, true)
  const two = [{ label: 'Yes' }, { label: 'No' }]
  const wrong = [
    [undefined, /options/], [{ question: 'Q', options: [{ label: 'One' }] }, /2 to 6/], [{ question: 'Q', options: 'abc' }, /list/],
    [{ question: 'Q', options: Array.from({ length: 7 }, (_, at) => ({ label: `o${at}` })) }, /2 to 6/],
    [{ question: '', options: two }, /`question` is empty/], [{ question: 'x'.repeat(241), options: two }, /at most 240/], [{ question: 7, options: two }, /must be a text/],
    [{ question: 'Q', options: [{ label: 'x'.repeat(61) }, { label: 'b' }] }, /at most 60/], [{ question: 'Q', options: [{ label: 'a', description: 'x'.repeat(141) }, { label: 'b' }] }, /at most 140/],
    [{ question: 'Q', options: [{ label: 'a\u202Eb' }, { label: 'b' }] }, /invisible/], [{ question: 'Q', options: [{ label: 'Yes' }, { label: 'yes' }] }, /same label/],
    [{ question: 'Q', options: two.map((one) => ({ ...one, recommended: true })) }, /recommended/], [{ question: 'Q', options: [{ label: 'a', recommended: 'yes' }, { label: 'b' }] }, /true or false/],
    [{ question: 'Q', kind: 'form', options: two }, /`kind`/], [{ question: 'Q', kind: 'confirm', options: [...two, { label: 'Maybe' }] }, /exactly two/], [{ question: 'Q', kind: 'confirm', other: true, options: two }, /exactly two/],
  ]
  for (const [input, reason] of wrong) assert.throws(() => readChoice(input), reason, JSON.stringify(input))
  assert.ok(SHOW_CHOICE.description.length < 1000)
})

test('an answer has to fit the choice', () => {
  const one = readChoice(COLORS)
  const many = readChoice({ ...COLORS, kind: 'many', other: true })
  assert.deepEqual(readAnswer(one, { picked: [1] }), { picked: [1] })
  assert.deepEqual(readAnswer(many, { picked: [1, 0], other: ' Green ' }), { picked: [0, 1], other: 'Green' })
  for (const [choice, answer] of [[one, {}], [one, { picked: [0, 1] }], [one, { picked: [2] }], [one, { picked: ['0'] }], [one, { picked: [0, 0] }], [one, { picked: 0 }], [one, { other: 'Green' }], [many, { other: ' ' }], [many, { other: 'x'.repeat(1001) }], [many, { picked: [0.5] }], [many, { picked: [0], other: 5 }]]) {
    assert.throws(() => readAnswer(choice, answer), { code: 'invalid' }, JSON.stringify(answer))
  }
})

test('the pick is the next message of the user, and the agent goes on from it', async (t) => {
  const { hub, api, say, calls } = space(t)(ask())
  const card = await say('Ask')
  assert.equal(card.text, 'Which color?\n\n- Blue: Calm\n- Red')
  assert.equal(card.choice.answer, undefined)
  assert.ok(!hub.working, 'nothing waits for the answer')

  const answer = { chat: 'c', message: card.id, picked: [0], reply: 'r1' }
  assert.equal((await post(api, 'choose', answer)).status, 200)
  await idle(hub)
  const { messages } = chatOf(hub)
  assert.deepEqual(messages.map(({ role, text }) => [role, text]).slice(2), [['user', 'Blue'], ['assistant', 'heard Blue']])
  assert.deepEqual(cardOf(hub).choice.answer, { picked: [0], message: 'r1' })

  const [, shown, picked] = calls[1].messages
  assert.equal(shown.text, '')
  assert.match(shown.note, /"Which color\?".*"Blue", "Red"/)
  assert.match(picked.note, /answer to your choice "Which color\?".*no permission/)
})

test('a choice is answered once, also from two devices at the same moment', async (t) => {
  const server = space(t)(ask())
  const { hub, api, say, calls } = server
  const { net, device } = devices(t, server)
  const phone = await device()
  const pc = await device()
  const card = await say('Ask')
  await until(() => pc.read().chats.find(({ id }) => id === 'c')?.messages.at(-1).choice && phone.read().chats.find(({ id }) => id === 'c')?.messages.at(-1).choice)
  net.slow = 5
  const both = await Promise.allSettled([
    phone.command('choose', { chat: 'c', message: card.id, picked: [0], reply: 'a' }),
    pc.command('choose', { chat: 'c', message: card.id, picked: [1], reply: 'b' }),
  ])
  assert.deepEqual(both.map(({ status }) => status).sort(), ['fulfilled', 'rejected'])
  assert.match(both.find(({ status }) => status === 'rejected').reason.message, /already been answered/)
  await idle(hub)
  const { answer } = cardOf(hub).choice
  await until(() => [phone, pc].every((mirror) => mirror.read().chats.find(({ id }) => id === 'c').messages[1].choice.answer?.message === answer.message && !mirror.read().turns.c))
  assert.deepEqual(phone.read().chats, pc.read().chats)

  assert.equal((await post(api, 'choose', { chat: 'c', message: card.id, picked: answer.picked, reply: answer.message })).status, 200)
  assert.equal(calls.length, 2, 'a repeated request asks nothing again')
  assert.equal((await post(api, 'choose', { chat: 'c', message: card.id, picked: [1], reply: 'z' })).status, 409)
})

test('a wrong answer changes nothing, and the choice stays open', async (t) => {
  const { hub, api, say } = space(t)(ask())
  const card = await say('Ask')
  const send = async (change) => (await post(api, 'choose', { chat: 'c', message: card.id, picked: [0], reply: 'r', ...change })).status
  assert.deepEqual([await send({ picked: [5] }), await send({ picked: [] }), await send({ other: 'Green' }), await send({ reply: '' }), await send({ reply: 'Ask' }), await send({ message: 'Ask' }), await send({ chat: 'none' })], [400, 400, 400, 400, 400, 409, 404])
  assert.equal(chatOf(hub).messages.length, 2)
  assert.equal(await send({}), 200)
  await idle(hub)
})

test('several answers and own words go together', async (t) => {
  const { hub, say } = space(t)(ask({ ...COLORS, kind: 'many', other: true }))
  const card = await say('Ask')
  hub.choose({ chat: 'c', message: card.id, picked: [1, 0], other: 'Green', reply: 'r' })
  await idle(hub)
  assert.equal(chatOf(hub).messages.find(({ id }) => id === 'r').text, 'Blue\nRed\nGreen')
  assert.deepEqual(cardOf(hub).choice.answer, { picked: [0, 1], other: 'Green', message: 'r' })
})

test('a message typed instead closes the choice', async (t) => {
  const { hub, api, say } = space(t)(ask())
  const card = await say('Ask')
  assert.equal((await say('Surprise me')).text, 'heard Surprise me')
  assert.equal(cardOf(hub).choice.closed, true)
  const late = await post(api, 'choose', { chat: 'c', message: card.id, picked: [0], reply: 'r' })
  assert.deepEqual([late.status, late.error], [409, 'This choice is no longer open.'])
})

test('open and answered choices survive a restart of the server', async (t) => {
  const serve = space(t)
  const first = serve(ask())
  const card = await first.say('Ask')
  first.close()
  const second = serve(ask())
  assert.equal(cardOf(second.hub).choice.answer, undefined)
  assert.equal(cardOf(second.hub).choice.closed, undefined)
  second.hub.choose({ chat: 'c', message: card.id, picked: [1], reply: 'r' })
  await idle(second.hub)
  second.close()
  const third = serve(ask())
  assert.deepEqual(cardOf(third.hub).choice.answer, { picked: [1], message: 'r' })
  assert.throws(() => third.hub.choose({ chat: 'c', message: card.id, picked: [0], reply: 'x' }), { code: 'conflict' })
})

test('only one choice waits at a time, and no agent can answer one', async (t) => {
  const said = []
  const server = space(t)(async (request, use) => {
    if (request.messages.at(-1).text !== 'Ask') return 'ok'
    said.push(await use('show_choice', { question: 'Q', options: [] }), await use('show_choice', COLORS), await use('show_choice', COLORS))
    said.push(await use('choose', { chat: 'c', message: 's', picked: [0], reply: 'r' }), (await use()).map(({ name }) => name))
    return ''
  })
  const { hub, chat, say } = server
  const card = await say('Ask')
  assert.match(said[0], /^ERROR .*2 to 6/)
  assert.match(said[1], /^Shown\. End your reply now/)
  assert.match(said[2], /^ERROR .*already waits/)
  assert.match(said[3], /^ERROR There is no such tool/)
  assert.ok(said[4].includes('show_choice') && !said[4].includes('choose'))
  assert.equal(ACCESS.choose.level, 'never')
  assert.ok(!Object.hasOwn(reach({ chat, hub }).commands, 'choose'))

  await hub.request({ chat: 'c', by: 'meldbot', text: 'Blue' })
  await hub.wake({ chat: 'c', by: 'background', text: 'Task finished: x' })
  await idle(hub)
  assert.deepEqual([cardOf(hub).choice.answer, cardOf(hub).choice.closed], [undefined, undefined], 'words of an agent or the app are not the answer')
  hub.choose({ chat: 'c', message: card.id, picked: [0], reply: 'r' })
  await idle(hub)
  assert.equal(cardOf(hub).choice.answer.message, 'r')
})

test('a reply nobody asked for in person cannot show a choice', async (t) => {
  let asked
  const { hub, say } = space(t)(async (request, use) => {
    if (request.messages.at(-1).text === 'Someone else asks') asked = await use('show_choice', COLORS)
    return 'done'
  })
  await say('Hi')
  await hub.request({ chat: 'c', by: 'other', text: 'Someone else asks' })
  assert.match(asked, /^ERROR .*not here to pick/)
  assert.equal(cardOf(hub), undefined)
})

test('a workflow has no choices to wait for', async (t) => {
  const seen = []
  const { make, flows, ended } = space(t)(async (request, use) => {
    seen.push((await use()).some(({ name }) => name === 'show_choice'), await use('show_choice', COLORS), request.instructions.includes('show_choice'))
    return `result of ${taskOf(request)}`
  })
  await make([add('a'), add('e', { kind: 'end', text: '' }), link('start', 'a'), link('a', 'e')])
  flows.start({ id: 'w', run: 'r' })
  assert.equal((await ended('r')).state, 'done')
  assert.deepEqual([seen[0], seen[2]], [false, false])
  assert.match(seen[1], /^ERROR/)
})

test('an answer given before the reply ends reaches the agent, with the choice above it', async (t) => {
  const go = Promise.withResolvers()
  const { hub, say, calls } = space(t)(async (request, use) => {
    if (request.messages.at(-1).text !== 'Ask') return `heard ${request.messages.at(-1).text}`
    await use('show_choice', COLORS)
    await go.promise
    return 'Take your time'
  })
  const over = say('Ask')
  await until(() => hub.snapshot().turns.c?.tail.some(({ choice }) => choice))
  const card = hub.snapshot().turns.c.tail.find(({ choice }) => choice)
  hub.choose({ chat: 'c', message: card.id, picked: [1], reply: 'r' })
  assert.throws(() => hub.choose({ chat: 'c', message: card.id, picked: [0], reply: 'x' }), { code: 'conflict' })
  go.resolve()
  await over
  await idle(hub)
  assert.equal(calls.at(-1).messages.at(-1).text, 'Red')
  assert.match(calls.at(-1).messages.at(-1).note, /Which color/)
  const { messages } = chatOf(hub)
  assert.equal(messages.at(-1).text, 'heard Red')
  assert.ok(messages.findIndex(({ id }) => id === card.id) < messages.findIndex(({ id }) => id === 'r'))
  assert.equal(messages.filter(({ text }) => text === 'Red').length, 1)
})

test('a pick never allows what an agent asked permission for', async (t) => {
  const allowed = []
  const server = space(t)(async (request, use, signal) => {
    if (request.messages.at(-1).text !== 'Ask') return `heard ${request.messages.at(-1).text}`
    await use('show_choice', { question: 'May I delete it?', kind: 'confirm', options: [{ label: 'Yes' }, { label: 'No' }] })
    allowed.push(await server.asks.ask({ title: 'Bash', detail: 'rm -rf x' }, signal))
    return ''
  })
  const { hub, say, asks } = server
  const over = say('Ask')
  await until(() => asks.list.length === 1 && hub.snapshot().turns.c?.tail.some(({ choice }) => choice))
  const card = hub.snapshot().turns.c.tail.find(({ choice }) => choice)
  hub.choose({ chat: 'c', message: card.id, picked: [0], reply: 'r' })
  await over
  await idle(hub)
  assert.deepEqual(allowed, [false])
  assert.equal(chatOf(hub).messages.at(-1).text, 'heard Yes')
})

test('stopping the reply closes the choice, and asking again takes it away', async (t) => {
  const { hub, say } = space(t)(async (request, use) => {
    await use('show_choice', COLORS)
    await pause(5000)
  })
  void say('Ask').catch(() => {})
  await until(() => hub.snapshot().turns.c?.tail.some(({ choice }) => choice))
  hub.stop({ chat: 'c' })
  const { messages } = chatOf(hub)
  assert.equal(messages[1].choice.closed, true)
  assert.equal(messages.at(-1).error, 'Reply stopped.')
  hub.retry({ chat: 'c', after: messages.at(-1).id })
  assert.equal(chatOf(hub).messages.length, 1)
})

test('a copy ending at the choice can be answered anew, and an edited answer closes it', async (t) => {
  const { hub, say } = space(t)(ask())
  const card = await say('Ask')
  hub.choose({ chat: 'c', message: card.id, picked: [0], reply: 'r' })
  await idle(hub)
  hub.branch({ chat: 'c', after: card.id, copy: 'd' })
  assert.deepEqual([cardOf(hub, 'd').choice.answer, cardOf(hub, 'd').choice.closed], [undefined, undefined])
  hub.branch({ chat: 'c', after: chatOf(hub).messages.at(-1).id, copy: 'e' })
  assert.equal(cardOf(hub, 'e').choice.answer.message, 'r')
  hub.edit({ chat: 'c', message: 'r', next: { id: 'n', text: 'Purple' } })
  await idle(hub)
  assert.deepEqual([cardOf(hub).choice.answer, cardOf(hub).choice.closed], [undefined, true])
  assert.equal(chatOf(hub).messages.at(-1).text, 'heard Purple')
})

test('a suggested message does not stand beside an open choice', async (t) => {
  const { say, hub } = space(t)(async (_, use) => {
    await use('show_choice', COLORS)
    return '<chat-title>Colors</chat-title><chat-next>Pick for me</chat-next>'
  })
  await say('Ask')
  assert.deepEqual([chatOf(hub).next, chatOf(hub).title], [undefined, 'Colors'])
})

test('words said beside a choice stay above it', () => {
  let ids = 0
  const timeline = createTimeline({ newId: () => `t${++ids}`, now: () => 1 })
  const picture = { name: 'P', kind: 'image', data: 'x' }
  timeline.apply('Before')
  timeline.apply({ step: true })
  timeline.choose(readChoice(COLORS))
  timeline.apply('Af')
  timeline.apply('ter')
  timeline.apply({ picture })
  assert.deepEqual(timeline.tail.map(({ text, files, choice }) => (choice ? 'choice' : files ? 'picture' : text)), ['Before', 'picture', 'After', 'choice'])
  assert.ok(timeline.answered)
  const { messages } = timeline.finish({ error: 'Broken' })
  assert.equal(messages.at(-1).error, 'Broken')
  assert.equal(messages.at(-2).choice.closed, true)
})

test('a chat handed over by a device keeps only well-formed choices', (t) => {
  const { hub } = space(t)()
  const choice = readChoice(COLORS)
  const text = textOf(choice)
  hub.adopt({ chats: [{ id: 'old', title: 'Old', messages: [
    { id: '1', role: 'assistant', text, choice: { ...choice, answer: { picked: [0], message: '2' } } }, { id: '2', role: 'user', text: 'Blue', delivery: 'received' },
    { id: '3', role: 'assistant', text, choice: { question: 'Q' } }, { id: '4', role: 'assistant', text, choice },
  ] }] })
  assert.deepEqual(chatOf(hub, 'old').messages.map((message) => message.choice), [{ ...choice, answer: { picked: [0], message: '2' } }, undefined, undefined, choice])
  assert.equal(readSaved({ ...choice, answer: { picked: [9], message: '2' } }).closed, true)
  assert.equal(readSaved({ ...choice, answer: { picked: [0] } }).closed, true)
})

test('the chat names the question that waits, until it is answered or closed', (t) => {
  t.after(() => setLanguage('en'))
  const card = (id, choice) => ({ id, role: 'assistant', text: '', choice: { ...readChoice(COLORS), ...choice } })
  const words = { id: 'w', role: 'assistant', text: 'And later' }
  assert.equal(pendingOf(undefined), undefined)
  assert.equal(pendingOf([words, card('a', { answer: { picked: [0], message: 'r' } }), card('b', { closed: true })]), undefined)
  assert.deepEqual(pendingOf([card('a'), words]), { id: 'a', label: 'Waiting for your answer', question: 'Which color?' })
  assert.equal(pendingOf([words], { tail: [card('b', { kind: 'confirm' })] }).label, 'Waiting for your confirmation')
  setLanguage('pl')
  assert.deepEqual(pendingOf([card('a'), words], { tail: [card('b')] }), { id: 'a', label: 'Czekam na Twoje odpowiedzi: 2', question: 'Which color?' })
})
