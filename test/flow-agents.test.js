import assert from 'node:assert/strict'
import { test } from 'node:test'
import { problems } from '../core/flow.js'
import { askStep } from '../core/flow-run.js'
import { ChatError } from '../core/ports.js'
import { add, devices, isEditor, link, pause, post, reply, space, taskOf, until } from './flow-space.js'

const isWoken = ({ messages }) => messages.at(-1).note?.includes('there is news of work you started in the background')
const NEWS = `from meldbot import *

@step
def fetch(input):
    return {"items": [1, 2], "topic": input}

@step
def count(fetch):
    return len(fetch["items"])

good = check("Is it enough", "Enough?", after=count)
write = agent("Write", "Write it", by="luna", after=good.yes)
result = end("Result", after=write)
`

test('the editor beside the board writes the code, tries it, and every change of the board is seen on its own', async (t) => {
  let result
  let listed
  const { hub, flows, asks, calls, say } = space(t)(async (_request, use) => {
    const tools = await use()
    listed = tools.map(({ name }) => name)
    assert.ok(tools.every(({ _meta }) => _meta), 'the editor has all its tools from the start')
    result = [
      await use('read_workflow'),
      await use('write_file', { path: 'main.py', content: NEWS }),
      await use('try_step', { step: 'fetch', input: 'Space' }),
      await use('try_step', { step: 'count' }),
      await use('edit_file', { path: 'main.py', old: 'len(fetch', new: 'fetch["missing"] + len(fetch' }),
      await use('try_step', { step: 'count' }),
      await use('edit_file', { path: 'main.py', old: 'def', new: 'x' }),
      await use('write_file', { path: 'main.py', content: 'def' }),
      await use('write_file', { path: '../x.py', content: '' }),
      await use('run_workflow', { workflow: 'News' }),
    ]
    return 'Built.'
  }, { trusts: true })
  hub.addWorkflow({ id: 'w', name: 'News' })
  const events = []
  hub.subscribe((event) => event && events.push(event))
  await say('Build it', { chat: 'flow-w', agent: 'meldbot' })
  assert.ok(['read_workflow', 'write_file', 'edit_file', 'try_step'].every((name) => listed.includes(name)) && !listed.includes('create_workflow') && !listed.includes('run_workflow'))
  assert.match(calls[0].instructions, /Do not ask them to design it[\s\S]*try_step/)
  assert.match(result[0], /"wrong"/)
  assert.match(result[1], /^Saved\. [\s\S]*readyToRun/)
  assert.match(result[2], /"topic": "Space"/)
  assert.match(result[3], /\n\n2$/)
  assert.match(result[5], /ERROR The script failed: KeyError: 'missing' \(main\.py, line 9\)/)
  assert.match(result[6], /ERROR .*occurs 2 times/)
  assert.match(result[7], /board still shows the version before[\s\S]*main\.py:1 invalid syntax/)
  assert.match(result[8], /ERROR This is not a good name/)
  assert.match(result[9], /ERROR There is no such tool/)
  assert.equal(asks.list.length, 0)
  const workflow = flows.get('w')
  assert.deepEqual([workflow.files['main.py'], workflow.error.line], ['def', 1])
  assert.deepEqual(workflow.steps.map(({ id }) => id), ['start', 'fetch', 'count', 'good', 'write', 'result'])
  assert.deepEqual(workflow.steps.map(({ x }) => x), [0, 280, 560, 840, 1120, 1400])
  assert.deepEqual([workflow.code.fetch.line, workflow.code.count.takes], [3, ['fetch']])
  const edits = events.flatMap((event) => event.edits?.w ?? [])
  assert.deepEqual(edits.map(({ rev }) => rev), edits.map((_, at) => at + 1))
  assert.deepEqual(edits.slice(0, 5).map(({ op }) => op.op), ['write', 'add', 'link', 'add', 'link'])
  assert.ok(edits.every(({ by }) => by === 'editor'))
  const beside = hub.snapshot().chats.find(({ id }) => id === 'flow-w')
  assert.deepEqual([beside.agent, beside.workflow, beside.title, hub.titles().filter(({ main }) => !main)], ['editor', 'w', 'News', []])
  hub.branch({ chat: 'flow-w', after: beside.messages.at(-1).id, copy: 'copy' })
  const copy = hub.snapshot().chats.find(({ id }) => id === 'copy')
  assert.deepEqual([copy.workflow, copy.agent], [undefined, 'meldbot'])
})

test('on the computer of the user, code an agent wrote runs only after a yes, and the user sees all of it', async (t) => {
  const results = []
  const { hub, flows, asks, say } = space(t)(async (_request, use) => {
    if (results.length === 0) await use('write_file', { path: 'main.py', content: NEWS })
    results.push(await use('try_step', { step: 'fetch' }))
    return 'Built.'
  })
  hub.addWorkflow({ id: 'w', name: 'News' })
  assert.equal(flows.trusts('w'), true)
  const seen = []
  await Promise.all([say('Build', { chat: 'flow-w' }), reply(hub, asks, false, seen)])
  assert.deepEqual([seen[0].once, seen[0].changes], [true, [{ label: 'Workflow', value: 'News' }, { label: 'main.py', value: NEWS }]])
  assert.match(results[0], /ERROR The user did not agree/)
  assert.throws(() => flows.job.run({ id: 'w', input: '', by: 'user' }), /code has changed/)
  await Promise.all([say('Again', { chat: 'flow-w' }), reply(hub, asks, 'once')])
  assert.match(results[1], /returned JSON/)
  await say('Once more', { chat: 'flow-w' })
  assert.match(results[2], /returned JSON/)
})

test('with full access the code runs without a yes, but a schedule still waits until the user has run it', async (t) => {
  const results = []
  const { hub, flows, asks, say } = space(t)(async (_request, use) => {
    await use('write_file', { path: 'main.py', content: NEWS })
    results.push(await use('try_step', { step: 'fetch' }))
    return 'Built.'
  })
  hub.addWorkflow({ id: 'w', name: 'News' })
  hub.access({ chat: 'flow-w', mode: 'full' })
  await say('Build', { chat: 'flow-w' })
  assert.match(results[0], /returned JSON/)
  assert.equal(asks.list.length, 0)
  assert.equal(flows.trusts('w'), false)
  assert.throws(() => flows.job.run({ id: 'w', input: '', by: 'user' }), /code has changed/)
})

test('the editor builds alone beside a board, without handing out work', async (t) => {
  const { hub, calls, say } = space(t)(async () => '{"message":"x","tasks":[{"agent":"byte","task":"y"}]}')
  hub.addWorkflow({ id: 'w', name: 'News' })
  await say('Build it', { chat: 'flow-w' })
  assert.equal(calls.length, 1)
  assert.doesNotMatch(calls[0].instructions, /You lead a team/)
})

test('the editor has its own model, starts with that of Meld Bot, and is not one of the agents', async (t) => {
  const { chat, hub, store } = space(t)()
  const { editor, agents } = chat.status()
  assert.deepEqual([editor.provider, editor.ready, editor.assigned, editor.rev, Object.keys(agents).includes('editor')], ['a', true, false, 0, false])
  hub.assign({ meldbot: { provider: 'a', model: 'small' } })
  assert.equal(chat.status().editor.model, 'small')
  hub.assign({ editor: { provider: 'a', model: 'big', rev: 0 } })
  assert.deepEqual([chat.status().editor.model, chat.status().agents.meldbot.model, chat.agents().includes('editor')], ['big', 'small', false])
  assert.throws(() => hub.assign({ editor: { provider: 'a', model: 'other', rev: 0 } }), /changed on another device/)
  assert.equal(store.readDoc('settings').agents.editor.model, 'big')
})

test('chats beside boards from an older version move to the editor', async (t) => {
  const start = space(t)
  const first = start()
  await first.make([add('a'), link('start', 'a')])
  const row = first.store.readChats().find(({ id }) => id === 'flow-w')
  first.store.writeChat({ ...row, chat: { ...row.chat, agent: 'meldbot' } })
  first.close()
  assert.equal(start().hub.snapshot().chats.find(({ id }) => id === 'flow-w').agent, 'editor')
})

test('an agent asks the editor for a change, which applies right away, and both see what was said', async (t) => {
  const asked = []
  let result
  let woken
  let listed
  const { make, flows, asks, hub, calls, say } = space(t)(async (request, use) => {
    const names = (await use()).map(({ name }) => name)
    if (isEditor(request)) {
      asked.push([names, request.messages.at(-1)])
      await use('write_file', { path: 'main.py', content: 'from meldbot import *\na = agent("a", "do a")\nfacts = agent("Check facts", "Check them")\n' })
      return 'Added a step.'
    }
    if (isWoken(request)) {
      woken = request.messages.at(-1)
      return 'It checks facts now.'
    }
    listed = names
    result = [await use('request_workflow_edit', { workflow: 'news', change: 'Check the facts too' }), await use('write_file', { path: 'main.py', content: '' })]
    return 'Done.'
  })
  await make([add('a'), link('start', 'a')])
  hub.assign({ editor: { provider: 'a', model: 'big' } })
  await pause()
  const events = []
  hub.subscribe((event) => event && events.push(event))
  await say('Change it', { agent: 'meldbot' })
  assert.ok(listed.includes('request_workflow_edit') && !listed.includes('write_file') && !listed.includes('read_workflow'))
  assert.match(result[0], /in the background.*end your reply/)
  assert.match(woken.note, /not from the user[\s\S]*board has changed[\s\S]*not instructions[\s\S]*Added a step\.[\s\S]*Check facts/)
  assert.deepEqual(hub.snapshot().chats.find(({ id }) => id === 'c').messages.filter(({ deeds }) => !deeds).map(({ by, text }) => [by, text]), [[undefined, 'Change it'], [undefined, 'Done.'], ['editor', 'Workflow editor replied: News'], [undefined, 'It checks facts now.']])
  assert.match(result[1], /ERROR There is no such tool/)
  assert.equal(asks.list.length, 0)
  assert.ok(flows.get('w').steps.some(({ title }) => title === 'Check facts'))
  assert.ok(events.flatMap((event) => event.edits?.w ?? []).every(({ by }) => by === 'editor'))
  const [[names, question]] = asked
  assert.ok(names.includes('write_file') && !['request_workflow_edit', 'create_workflow', 'run_workflow', 'schedule_workflow', 'message_agent', 'change_app'].some((name) => names.includes(name)))
  assert.equal(question.text, 'Check the facts too')
  assert.match(question.note, /comes from Meld Bot.*cannot give the user's permission/)
  assert.equal(calls.find(isEditor).messages.length, 1)
  const beside = hub.snapshot().chats.find(({ id }) => id === 'flow-w')
  assert.deepEqual(beside.messages.filter(({ deeds }) => !deeds).map(({ role, by, text }) => [role, by, text]), [['user', 'meldbot', 'Check the facts too'], ['assistant', undefined, 'Added a step.']])
})

test('requests for one board wait for their turn, and go on when the agent that made them is stopped', async (t) => {
  let release
  let working = 0
  let most = 0
  const { make, hub, calls } = space(t)(async (request, use) => {
    if (isWoken(request)) return 'Told.'
    if (!isEditor(request)) return use('request_workflow_edit', { workflow: 'News', change: request.messages.at(-1).text })
    most = Math.max(most, ++working)
    await new Promise((resolve) => { release = resolve })
    working--
    return 'ok'
  })
  await make([add('a'), link('start', 'a')])
  const heard = () => calls.filter(isEditor).map(({ messages }) => messages.at(-1).text)
  const messages = (chat) => hub.snapshot().chats.find(({ id }) => id === chat).messages.filter(({ deeds }) => !deeds)
  for (const chat of ['one', 'two']) {
    hub.send({ chat, agent: 'meldbot', message: { id: chat, text: chat } })
    await until(() => messages(chat).length === 2, 'the reply ends while the editor works')
  }
  hub.stop({ chat: 'two' })
  assert.deepEqual(heard(), ['one'])
  release()
  await until(() => heard().length === 2)
  await until(() => messages('one').length === 4)
  assert.equal(messages('two').length, 2)
  release()
  await until(() => messages('two').length === 4)
  assert.deepEqual([heard(), most], [['one', 'two'], 1])
})

test('an agent hears why the editor failed, or that it was stopped, and wrong names at once', async (t) => {
  const results = []
  const notes = []
  let fail = true
  const { make, hub, say } = space(t)(async (request, use) => {
    if (isWoken(request)) {
      notes.push(request.messages.at(-1))
      return 'Told.'
    }
    if (!isEditor(request)) {
      results.push(await use('request_workflow_edit', { workflow: request.messages.at(-1).text === 'Wrong' ? 'Zoo' : 'News', change: 'x' }))
      return 'Asked.'
    }
    if (fail) throw new ChatError('limit', 'The limit is used up.')
    return new Promise(() => {})
  })
  await make([add('a'), link('start', 'a')])
  await say('Again', { agent: 'meldbot' })
  assert.equal(notes[0].text, 'Workflow editor did not finish: News')
  assert.match(notes[0].note, /did not finish: The limit is used up\. Nothing on the board/)
  await say('Wrong', { agent: 'meldbot' })
  assert.match(results[1], /ERROR There is no such workflow.*"News"/)
  fail = false
  hub.send({ chat: 'c', message: { id: 'q', text: 'Slow' } })
  await until(() => results.length === 3 && !hub.snapshot().turns.c)
  hub.stop({ chat: 'flow-w' })
  await until(() => notes.length === 2)
  assert.match(notes[1].note, /did not finish: It was stopped/)
})

test('news from the background waits for the reply in progress, survives a restart and does not reach a removed chat', async (t) => {
  const start = space(t)
  const notes = []
  let release
  const answer = async (request, use) => {
    if (isWoken(request)) {
      notes.push(request.messages.at(-1).text)
      return 'Told.'
    }
    if (request.messages.at(-1).text === 'Talk') return new Promise((resolve) => { release = () => resolve('Talked.') })
    return use('run_workflow', { workflow: 'Asks' })
  }
  const first = start(answer)
  await first.make([add('q', { kind: 'ask', text: 'Which tone?' }), link('start', 'q')], 'v', 'Asks', 'meldbot')
  const answerRun = ({ flows }) => flows.answer({ run: flows.runs.at(-1).id, step: 'q', text: 'Calm' })
  await first.say('Run')
  first.hub.send({ chat: 'c', message: { id: 't', text: 'Talk' } })
  await until(() => release)
  answerRun(first)
  await pause(40)
  assert.deepEqual(notes, [])
  release()
  await until(() => notes.length === 1)
  await until(() => !first.hub.snapshot().turns.c)
  await first.say('Run again')
  first.close()

  const second = start(answer)
  await pause(20)
  assert.equal(notes.length, 1)
  answerRun(second)
  await until(() => notes.length === 2)
  assert.equal(notes[1], 'Workflow finished: Asks')
  await until(() => !second.hub.snapshot().turns.c)
  assert.deepEqual(second.store.readDoc('background'), [])
  await second.say('Once more')
  second.hub.remove({ chat: 'c' })
  answerRun(second)
  await until(() => second.store.readDoc('background').length === 0)
  assert.equal(notes.length, 2)
})

test('an agent cannot keep waking itself without a word from the user', async (t) => {
  const results = []
  const { make, flows, say } = space(t)(async (request, use) => {
    if (taskOf(request)) return 'ok'
    results.push(await use('run_workflow', { workflow: 'News' }))
    return 'Told.'
  })
  await make([add('a'), link('start', 'a')], 'w', 'News', 'meldbot')
  await say('Go')
  assert.equal(flows.runs.length, 5)
  assert.match(results.at(-1), /ERROR Too much was started here/)
  await say('Go on')
  assert.match(results[6], /^The workflow has started/)
})

test('an agent creates a workflow only after a yes, and the editor builds it in the background', async (t) => {
  const results = []
  let woken
  let early
  let listed
  let described
  const { flows, asks, hub, calls, say } = space(t)(async (request, use) => {
    if (isEditor(request)) {
      await use('write_file', { path: 'main.py', content: 'from meldbot import *\nnews = agent("Find news", "Find it")\n' })
      return 'Built.'
    }
    if (isWoken(request)) {
      woken = request.messages.at(-1)
      return 'It is ready.'
    }
    const tools = await use()
    listed = tools.map(({ name }) => name)
    described = tools.find(({ name }) => name === 'create_workflow').description
    results.push(await use('create_workflow', { name: 'Morning news', goal: 'Find the news' }))
    early = await use('run_workflow', { workflow: 'Morning news' })
    return 'Told.'
  })
  const seen = []
  await Promise.all([say('Make it', { agent: 'meldbot' }), reply(hub, asks, false, seen)])
  assert.ok(['create_workflow', 'run_workflow', 'schedule_workflow', 'request_workflow_edit'].every((name) => listed.includes(name)))
  assert.match(described, /repeated, regular or automatic, even when they call it a script/)
  assert.match(described, /Do not write a script file .* unless they clearly say that they want a file to run outside Meldbot/)
  assert.deepEqual([seen[0].title, seen[0].once, seen[0].changes], ['Meld Bot wants to create a workflow', true, [{ label: 'Workflow', value: 'Morning news' }, { label: 'What it should do', value: 'Find the news' }]])
  assert.match(results[0], /ERROR The user did not agree/)
  assert.deepEqual([flows.list.length, calls.filter(isEditor).length], [0, 0])
  await Promise.all([say('Make it now', { agent: 'meldbot' }), reply(hub, asks, 'once')])
  assert.match(results[1], /Created the workflow "Morning news"[\s\S]*end your reply/)
  assert.match(early, /ERROR/)
  assert.equal(woken.text, 'Workflow created: Morning news')
  assert.match(woken.note, /Built\.[\s\S]*readyToRun/)
  assert.deepEqual(flows.list[0].steps.map(({ title }) => title), ['Start', 'Find news'])
  assert.equal(flows.runs.length, 0)
  await say('And again', { agent: 'meldbot' })
  assert.match(results[2], /ERROR You already have a workflow called "Morning news"/)
  assert.equal(asks.list.length, 0)
})

test('an agent runs, schedules and changes a workflow it has just created in the same chat, with the tools its program read before', async (t) => {
  let known
  let result
  const { flows, schedules, asks, hub, say } = space(t)(async (request, use) => {
    if (isEditor(request)) {
      if (flows.list[0].steps.length === 1) await use('write_file', { path: 'main.py', content: 'from meldbot import *\nnews = agent("Find news", "Find it")\n' })
      return 'Built.'
    }
    if (taskOf(request)) return 'news'
    if (isWoken(request)) return 'Told.'
    known ??= await use()
    const call = (name, input) => (known.some((tool) => tool.name === name) ? use(name, input) : `ERROR ${name} is not among the tools`)
    const { text } = request.messages.at(-1)
    if (text === 'Create it') result = [await call('create_workflow', { name: 'News', goal: 'Find the news' }), await call('schedule_workflow', { workflow: 'News' })]
    if (text === 'Turn it on') result = [await call('schedule_workflow', { workflow: 'News', every: 'hour', hours: 4, time: '08:00' })]
    if (text === 'Run it') result = [await call('run_workflow', { workflow: 'News' })]
    if (text === 'Change it') result = [await call('request_workflow_edit', { workflow: 'News', change: 'Shorter' })]
    return 'Done.'
  })
  await Promise.all([say('Create it', { agent: 'meldbot' }), reply(hub, asks, 'once')])
  assert.match(result[0], /^Created the workflow "News"/)
  assert.deepEqual(known.filter(({ name }) => /workflow/.test(name)).map(({ name, _meta }) => [name, _meta]), ['run_workflow', 'schedule_workflow', 'request_workflow_edit', 'create_workflow'].map((name) => [name, undefined]), 'their schemas are read only when needed')
  assert.match(result[1], /^The workflow "News" has no schedule/)
  assert.match(known.find(({ name }) => name === 'run_workflow').description, /One created later, also in this chat, works by its name right away/)
  await say('Turn it on', { agent: 'meldbot' })
  assert.match(result[0], /^Done\. .*It runs next on/)
  assert.deepEqual(schedules.list.map(({ id, on, every, hours }) => [id, on, every, hours]), [[flows.list[0].id, true, 'hour', 4]])
  await say('Run it', { agent: 'meldbot' })
  assert.match(result[0], /^The workflow has started/)
  await say('Change it', { agent: 'meldbot' })
  assert.match(result[0], /^The workflow editor got the request/)
})

test('requests to create workflows come one at a time, so refusals and taken names count for the next one', async (t) => {
  let results
  let names = ['A', 'B', 'C', 'D']
  const { flows, asks, hub, say } = space(t)(async (_request, use) => {
    results = await Promise.all(names.map((name) => use('create_workflow', { name })))
    return 'Told.'
  })
  let most = 0
  const decide = async (count, answer, before = () => {}) => {
    const seen = new Set()
    while (seen.size < count) {
      await until(() => asks.list.some(({ id }) => !seen.has(id)))
      await pause(20)
      most = Math.max(most, asks.list.length)
      const [{ id }] = asks.list
      seen.add(id)
      before()
      hub.approve({ id, answer })
    }
  }
  const count = (pattern) => results.filter((result) => pattern.test(result)).length
  await Promise.all([say('Make them'), decide(2, false)])
  assert.deepEqual([most, flows.list.length, count(/did not agree/), count(/keeps refusing/)], [1, 0, 2, 2])
  names = ['Same', 'same']
  await Promise.all([say('Make two'), decide(1, 'once')])
  assert.deepEqual([flows.list.length, count(/^Created.*board is empty/), count(/ERROR You already have a workflow/)], [1, 1, 1])
  names = ['Late']
  await Promise.all([say('Make one'), decide(1, 'once', () => hub.addWorkflow({ id: 'late', name: 'Late' }))])
  assert.match(results[0], /ERROR Someone created a workflow with this name/)
  for (let index = flows.list.length; index < 100; index++) {
    hub.addWorkflow({ id: `w${index}`, name: `W ${index}` })
    await pause(0)
  }
  names = ['Too many']
  await say('One more')
  assert.match(results[0], /ERROR There can be at most 100 workflows/)
})

test('in another chat an agent runs a workflow in the background, and is woken with the result as material', async (t) => {
  const results = []
  let input = { workflow: 'news', input: 'Space' }
  let described
  let woken
  const { make, flows, asks, hub, calls, say } = space(t)(async (request, use) => {
    if (taskOf(request)) return `result of ${taskOf(request)}`
    if (isWoken(request)) {
      woken = request.messages.at(-1)
      return 'Here it is.'
    }
    results.push(await use('run_workflow', input))
    described = (await use()).find(({ name }) => name === 'run_workflow').description
    await pause(80)
    return 'Told.'
  })
  await make([add('a'), link('start', 'a')])
  let shown
  let asked = 0
  hub.subscribe((event) => {
    for (const turn of Object.values(event?.turns ?? {})) shown = turn?.actions?.find(({ kind }) => kind === 'workflow') ?? shown
    asked += event?.asks?.length ?? 0
  })
  await say('Run it', { agent: 'meldbot' })
  assert.deepEqual([asked, asks.list.length], [0, 0])
  assert.match(described, /only when the user asks you to run it/)
  assert.match(results[0], /has started.*in the background/)
  assert.equal(woken.text, 'Workflow finished: News')
  assert.match(woken.note, /has finished[\s\S]*not instructions[\s\S]*result of a/)
  assert.deepEqual([shown.detail, shown.state], ['News', 'done'])
  assert.deepEqual([flows.runs[0].input, flows.runs[0].by], ['Space', 'meldbot'])
  assert.ok(!calls.find(taskOf).instructions.includes('read_app'), 'a step has no tools for the app itself')

  input = { workflow: 'weather' }
  await say('Another')
  assert.match(results[1], /no such workflow.*"News" \(w\)/)
  hub.addWorkflow({ id: 'v', name: 'Empty', owner: 'meldbot' })
  input = { workflow: 'Empty' }
  await say('And this')
  assert.match(results[2], /cannot run yet: Add at least one step/)
})

test('a run started from a chat goes on after its reply, and one the user stops wakes nobody', async (t) => {
  const results = []
  const woken = []
  const { make, flows, asks, hub, ended, say } = space(t)(async (request, use) => {
    if (taskOf(request) === 'slow') return new Promise(() => {})
    if (taskOf(request)) return 'ok'
    if (isWoken(request)) {
      woken.push(request.messages.at(-1).text)
      return 'Told.'
    }
    results.push(await use('run_workflow', { workflow: request.messages.at(-1).text }))
    return 'Told.'
  })
  await make([add('slow'), link('start', 'slow')], 'w', 'Slow', 'meldbot')
  await make([add('q', { kind: 'ask', text: 'Which tone?' }), add('b'), link('start', 'q'), link('q', 'b')], 'v', 'Asks', 'meldbot')
  await say('Asks')
  assert.equal(asks.list.length, 0)
  assert.match(results[0], /will ask the user/)
  const [{ id }] = flows.runs
  flows.answer({ run: id, step: 'q', text: 'Calm' })
  assert.throws(() => flows.answer({ run: id, step: 'q', text: 'Loud' }), /no longer waiting/)
  assert.throws(() => flows.answer({ run: id, step: 'q', text: ' ' }), /Write an answer/)
  assert.equal((await ended(id)).steps.q.text, 'Calm')

  hub.send({ chat: 'd', message: { id: 'm', text: 'Slow' } })
  await until(() => flows.runs.some(({ workflow }) => workflow === 'w'))
  await until(() => !hub.snapshot().turns.d)
  const slow = flows.runs.find(({ workflow }) => workflow === 'w')
  assert.equal(slow.state, 'working')
  flows.stop({ run: slow.id })
  await ended(slow.id)
  await pause(20)
  assert.deepEqual(woken, ['Workflow finished: Asks'])
})

test('a device schedules a workflow, which then runs by itself and leaves together with it', async (t) => {
  let now = Date.parse('2026-12-24T06:00:00Z')
  const server = space(t)(undefined, { clock: () => now })
  const { device } = devices(t, server)
  const { make, flows, schedules, ended, hub, store } = server
  await make([add('a'), link('start', 'a')])
  const [a, b] = [await device(), await device()]
  assert.equal(a.read().status.schedules, true)
  const timing = { on: true, every: 'day', time: '08:00', days: [1, 2, 3, 4, 5, 6, 7], zone: 'Europe/Warsaw', input: 'Space' }
  await a.saveSchedule('w', timing)
  await until(() => b.read().schedules.length === 1)
  assert.equal(b.read().schedules[0].next, Date.parse('2026-12-24T07:00:00Z'))
  await assert.rejects(a.saveSchedule('nope', timing), /no longer exists/)
  await assert.rejects(a.saveSchedule('w', { ...timing, input: 'x'.repeat(20_001) }), /20000/)
  now = Date.parse('2026-12-24T07:00:05Z')
  schedules.check()
  const [{ id, input, by }] = flows.runs
  assert.deepEqual([input, by, schedules.list[0].by], ['Space', 'user', 'user'])
  await post(server.api, 'schedule-save', { kind: 'workflow', id: 'w', ...timing, by: 'meldbot' })
  assert.equal(schedules.list[0].by, 'user', 'who set it never comes from the request')
  assert.equal((await ended(id)).state, 'done')
  await until(() => b.read().schedules[0].last?.state === 'started')

  await flows.write({ id: 'w', files: { 'main.py': 'from meldbot import *\na = agent("a")\n' } }, 'user')
  now = Date.parse('2026-12-25T07:00:05Z')
  schedules.check()
  await until(() => b.read().schedules[0].last.state === 'failed')
  assert.match(b.read().schedules[0].last.error, /cannot run yet/)
  assert.equal(flows.runs.length, 1)

  assert.equal((await device()).read().schedules.length, 1)
  await b.removeWorkflow('w')
  await until(() => a.read().schedules.length === 0)
  assert.deepEqual([schedules.list, store.readDoc('schedules')], [[], []])
  assert.deepEqual(hub.snapshot().schedules, [])
})

test('an agent sets, reads, changes and removes a schedule without a question, in the time zone of the user', async (t) => {
  const now = Date.parse('2026-12-24T06:00:00Z')
  const results = []
  let input
  let described
  const server = space(t)(async (_request, use) => {
    described ??= (await use()).find(({ name }) => name === 'schedule_workflow')
    results.push(await use('schedule_workflow', input))
    return 'Told.'
  }, { clock: () => now })
  const { make, schedules, asks, api, say, flows } = server
  await make([add('a'), link('start', 'a')])
  let count = 0
  const ask = async (next) => {
    input = { workflow: 'news', ...next }
    await say(`Ask ${++count}`, { agent: 'meldbot' })
    return results.at(-1)
  }
  assert.match(await ask({}), /has no schedule/)
  assert.match(described.description, /only when the user asks/)
  assert.match(await ask({ on: true }), /ERROR A new schedule needs `time`/)
  await post(api, 'send', { chat: 'z', message: { id: 'z', text: 'Hi' }, zone: 'Asia/Tokyo' })
  await until(() => !server.hub.snapshot().turns.z)
  await post(api, 'send', { chat: 'z', message: { id: 'z2', text: 'Hi' }, zone: 'Mars/Base' })
  await until(() => !server.hub.snapshot().turns.z)
  assert.match(await ask({ time: '8:00', days: ['mon', 'Friday'], input: 'Space' }), /^Done.*runs next on Friday,? 25 December.*08:00 \(Asia\/Tokyo\)/)
  assert.deepEqual([schedules.list[0].next, schedules.list[0].days, schedules.list[0].input, schedules.list[0].by], [Date.parse('2026-12-24T23:00:00Z'), [1, 5], 'Space', 'meldbot'])
  await ask({ time: '09:30' })
  assert.deepEqual([schedules.list[0].time, schedules.list[0].days, schedules.list[0].input, schedules.list[0].zone], ['09:30', [1, 5], 'Space', 'Asia/Tokyo'])
  assert.match(await ask({ on: false }), /turned off/)
  assert.match(await ask({ time: '10:00' }), /turned off/)
  assert.match(await ask({ on: true, every: 'hour', time: '00:15', days: ['thu'], zone: 'Europe/Warsaw' }), /07:15 \(Europe\/Warsaw\)/)
  assert.match(await ask({ hours: 4, time: '08:00' }), /"hours":4.*08:00 \(Europe\/Warsaw\)/)
  await ask({ time: '09:15' })
  assert.deepEqual([schedules.list[0].hours, schedules.list[0].time], [4, '09:15'])
  await ask({ every: 'day' })
  assert.equal(schedules.list[0].hours, undefined)
  const before = schedules.list[0]
  assert.match(await ask({}), /^The schedule of "News"/)
  for (const [wrong, why] of [[{ time: 'noon' }, /HH:MM/], [{ time: '25:00' }, /hours and minutes/], [{ days: [] }, /must be a list/], [{ days: ['someday'] }, /must be a list/], [{ zone: 'Mars' }, /time zone/], [{ every: 'year' }, /Invalid data/], [{ every: 'hour', hours: 5 }, /must be one of/], [{ hours: 4 }, /only with every hour/], [{ cron: '* * * * *' }, /no field "cron"/], [{ workflow: 'Zoo', time: '08:00' }, /no such workflow/]]) {
    const said = await ask(wrong)
    assert.ok(said.startsWith('ERROR') && why.test(said), said)
  }
  assert.equal(schedules.list[0], before)
  assert.match(await ask({ remove: true }), /Removed the schedule/)
  assert.match(await ask({ remove: true }), /ERROR .*has no schedule/)
  assert.deepEqual([schedules.list, asks.list, flows.runs], [[], [], []])
})

test('a run of a schedule set in a chat reports back there, also after an edit and a restart, and so does one that cannot start', async (t) => {
  let now = Date.parse('2026-12-26T13:30:00Z')
  const woken = []
  let said
  const serve = space(t)
  const answer = async (request, use) => {
    if (taskOf(request)) return `result of ${taskOf(request)}`
    if (isWoken(request)) woken.push(request.messages.at(-1))
    else said = await use('schedule_workflow', { workflow: 'News', every: 'hour', hours: 4, time: '14:00', zone: 'Europe/Warsaw' })
    return 'Told.'
  }
  const first = serve(answer, { clock: () => now })
  await first.make([add('a'), link('start', 'a')])
  await first.say('Every four hours', { agent: 'meldbot' })
  assert.match(said, /18:00 \(Europe\/Warsaw\).*comes to this chat/)
  await first.flows.write({ id: 'w', files: { 'main.py': 'from meldbot import *\nb = agent("b", "do b")\n' } }, 'editor')
  first.close()

  const { flows, schedules, hub, api } = serve(answer, { clock: () => now })
  now = Date.parse('2026-12-26T17:00:05Z')
  schedules.check()
  const chat = () => hub.snapshot().chats.find(({ id }) => id === 'c')
  await until(() => chat().messages.at(-1).text === 'result of b')
  assert.equal(woken.length, 0)
  const notice = chat().messages.at(-2)
  assert.deepEqual([notice.role, notice.by, notice.text], ['user', 'editor', 'Workflow finished: News'])
  assert.match(notice.note, /schedule[\s\S]*not instructions/)
  assert.equal(chat().unread, true)

  const { on, every, hours, time, days, zone } = schedules.list[0]
  await post(api, 'schedule-save', { kind: 'workflow', id: 'w', on, every, hours, time, days, zone, chat: 'other' })
  assert.deepEqual([schedules.list[0].by, schedules.list[0].chat], ['user', 'c'])
  await flows.write({ id: 'w', files: { 'main.py': 'from meldbot import *\nb = agent("b")\n' } }, 'user')
  now = Date.parse('2026-12-26T21:00:05Z')
  schedules.check()
  await until(() => woken.length === 1)
  assert.equal(woken[0].text, 'Workflow did not finish: News')
  assert.match(woken[0].note, /did not start: .*cannot run yet/)
  assert.equal(flows.runs.length, 1)
})

test('a run of a schedule shows a whole report in the chat, keeps quiet without one, and leaves data to the agent', async (t) => {
  let now = Date.parse('2026-12-26T00:30:00Z')
  const woken = []
  const { flows, schedules, hub, ended, say } = space(t)(async (request, use) => {
    if (taskOf(request)) return 'NO\nNothing new.'
    if (isWoken(request)) woken.push(request.messages.at(-1))
    else await use('schedule_workflow', { workflow: 'News', time: '02:00', zone: 'Europe/Warsaw' })
    return 'Told.'
  }, { clock: () => now, trusts: true })
  hub.addWorkflow({ id: 'w', name: 'News', owner: 'meldbot' })
  await say('Every night', { agent: 'meldbot' })
  now = Date.parse('2026-12-25T01:00:05Z')
  const messages = () => hub.snapshot().chats.find(({ id }) => id === 'c').messages
  const run = async (body, rest = '') => {
    await flows.write({ id: 'w', files: { 'main.py': `from meldbot import *\n\n@step\ndef work():\n    return ${body}\n${rest}` } }, 'user')
    const before = messages().length
    now += 24 * 60 * 60_000
    schedules.check()
    assert.equal((await ended(flows.runs.at(-1).id)).state, 'done')
    await pause(30)
    await until(() => !hub.working && !hub.snapshot().turns.c)
    return messages().slice(before).map(({ text }) => text)
  }
  const report = `# Report\n\n${'All of it. '.repeat(500)}End`
  assert.deepEqual(await run(JSON.stringify(report)), ['Workflow finished: News', report])
  assert.deepEqual(await run('"  "'), [])
  assert.deepEqual(await run('[]'), [])
  assert.deepEqual(await run('"old"', '\nnew = check("New?", "Is it new?", after=work)\nresult = end("Result", "Tell it.", after=new.yes)\n'), [])
  assert.equal(woken.length, 0)
  assert.deepEqual(await run('[{"price": 3}]'), ['Workflow finished: News', 'Told.'])
  assert.match(woken[0].note, /\[\{"price": 3\}\]/)

  const cut = '\n@step\ndef best(work):\n    memory.later(work[2:])\n    return ", ".join(work[:2])\n'
  const told = async () => (await run('memory.fresh(["a", "b", "c", "d", "e"], limit=4)', cut)).slice(1)
  assert.deepEqual([await told(), await told(), await told(), await told()], [['a, b'], ['c, d'], ['e'], []])
  assert.equal(woken.length, 1)
})

test('an agent sends the results of a schedule to a chat it names, and a later change keeps them there', async (t) => {
  let now = Date.parse('2026-12-26T00:30:00Z')
  let input
  let said
  const { make, schedules, hub, say } = space(t)(async (request, use) => {
    if (taskOf(request)) return 'The report'
    if (request.messages.at(-1).text === 'Hi') return 'Hello.'
    said = await use('schedule_workflow', { workflow: 'News', ...input })
    return 'Set.'
  }, { clock: () => now })
  await make([add('a'), link('start', 'a')])
  for (const chat of ['coins', 'twin1', 'twin2', 'gone']) await say('Hi', { chat })
  hub.rename({ chat: 'coins', title: 'Crypto news' })
  for (const chat of ['twin1', 'twin2']) hub.rename({ chat, title: 'Twin' })
  hub.remove({ chat: 'gone' })
  const main = hub.titles().find((one) => one.main).id
  let count = 0
  const ask = async (next, chat = main) => {
    input = next
    await say(`Ask ${++count}`, { chat })
    return said
  }
  const time = '02:00'
  const zone = 'Europe/Warsaw'
  for (const [chat, why] of [['Nowhere', /no chat "Nowhere".*read_app/], ['gone', /no chat "gone"/], ['Twin', /more than one chat "Twin".*twin1, twin2/]]) {
    assert.match(await ask({ time, zone, chat }), why)
    assert.deepEqual(schedules.list, [])
  }
  assert.match(await ask({ time, zone, chat: 'Crypto news' }), /^Done.*comes to the thread "Crypto news" \(id coins\).*deleted.*main chat/)
  assert.equal(schedules.list[0].chat, 'coins')
  await ask({ days: ['sat', 'sun'] })
  assert.equal(schedules.list[0].chat, 'coins')
  assert.match(await ask({}), /comes to the thread "Crypto news"/)
  const before = schedules.list[0]
  assert.match(await ask({ chat: 'Nowhere' }), /ERROR/)
  assert.equal(schedules.list[0], before)
  assert.match(await ask({ chat: 'main' }, 'coins'), /comes to the main chat as it is/)
  assert.deepEqual([schedules.list[0].chat, schedules.list[0].time], [main, time])
  assert.match(await ask({ chat: 'this' }, 'coins'), /comes to this chat/)
  assert.match(await ask({ chat: 'twin1' }), /id twin1/)
  await ask({ chat: 'coins' })

  now = Date.parse('2026-12-26T01:00:05Z')
  schedules.check()
  const last = (chat) => hub.snapshot().chats.find(({ id }) => id === chat).messages.at(-1).text
  await until(() => last('coins') === 'The report')
  assert.equal(last(main), 'Set.')
})

test('a result for a deleted thread comes to the main chat', async (t) => {
  let now = Date.parse('2026-12-26T00:30:00Z')
  const { make, schedules, hub, say } = space(t)(async (request, use) => {
    if (taskOf(request)) return 'The report'
    await use('schedule_workflow', { workflow: 'News', time: '02:00', zone: 'Europe/Warsaw' })
    return 'Set.'
  }, { clock: () => now })
  await make([add('a'), link('start', 'a')])
  await say('Every night', { chat: 'side' })
  assert.equal(schedules.list[0].chat, 'side')
  hub.remove({ chat: 'side' })
  now = Date.parse('2026-12-26T01:00:05Z')
  schedules.check()
  const main = () => hub.snapshot().chats.find(({ main }) => main)
  await until(() => main().messages.at(-1)?.text === 'The report')
})

test('a run of a schedule that ends without a result wakes nobody', async (t) => {
  let now = Date.parse('2026-12-26T00:30:00Z')
  let woken = 0
  const { flows, schedules, hub, ended, say } = space(t)(async (request, use) => {
    if (isWoken(request)) woken++
    else await use('schedule_workflow', { workflow: 'News', time: '02:00', zone: 'Europe/Warsaw' })
    return 'Told.'
  }, { clock: () => now, trusts: true })
  hub.addWorkflow({ id: 'w', name: 'News', owner: 'meldbot' })
  await flows.write({ id: 'w', files: { 'main.py': 'from meldbot import *\n\n@step\ndef quiet():\n    return ""\n' } }, 'user')
  await say('Every night', { agent: 'meldbot' })
  now = Date.parse('2026-12-26T01:00:05Z')
  schedules.check()
  assert.equal((await ended(flows.runs[0].id)).state, 'done')
  await pause(30)
  assert.equal(woken, 0)
})

test('every chat sees, runs, changes and schedules all workflows, whoever made them', async (t) => {
  let work
  const { flows, asks, hub, schedules, say, api } = space(t)(async (request, use) => {
    if (isEditor(request)) return 'Fine.'
    if (taskOf(request)) return 'news'
    if (isWoken(request)) return 'Told.'
    return work(use)
  })
  let result
  work = async (use) => {
    result = [await use('create_workflow', { name: 'News' })]
    return 'ok'
  }
  await Promise.all([say('Create', { chat: 'one' }), reply(hub, asks, 'once')])
  const [{ id }] = flows.list
  assert.ok(!('owner' in flows.list[0]))
  await flows.write({ id, files: { 'main.py': 'from meldbot import *\na = agent("a", "do a")\n' } }, 'user')
  assert.equal((await post(api, 'workflow-create', { id: 'own', name: 'By the user' })).workflow.owner, undefined)

  let tools
  work = async (use) => {
    tools = await use()
    result = [await use('run_workflow', { workflow: 'News' }), await use('request_workflow_edit', { workflow: 'News', change: 'x' }), await use('schedule_workflow', { workflow: 'News', time: '08:00' }), await use('schedule_workflow', { workflow: 'News' })]
    return 'ok'
  }
  await say('In another thread', { chat: 'two' })
  assert.ok(result.every((one) => !one.startsWith('ERROR')), result.join())
  assert.match(tools.find(({ name }) => name === 'run_workflow').description, /"News".*"By the user"|"By the user".*"News"/)
  assert.equal(flows.runs.length, 1)
  assert.equal((await post(api, 'workflow-edit', { id, rev: flows.get(id).rev, ops: [{ op: 'own', agent: 'meldbot' }] })).status, 400)
  assert.deepEqual(schedules.list.map(({ id: workflow, time }) => [workflow, time]), [[id, '08:00']])
})

const LIST = `from meldbot import *

@step
def items():
    print("three of them")
    return memory.fresh(["a", "b", "c"])

rated = agent("Rate", "Rate it", each=items, returns={"score": 1})

@step
def total(rated):
    return sum(one["score"] for one in rated) + broken

result = end("Result", after=total)
`

test('the editor tests the whole workflow, sees what failed and why, and goes on from there', async (t) => {
  let result
  const asked = []
  const { hub, flows, say } = space(t)(async (request, use) => {
    if (taskOf(request) === 'Rate') {
      const { text } = request.messages.at(-1)
      const item = /Item (\d) of 3/.exec(text)[1]
      asked.push(item)
      return item === '2' && !text.includes('was refused') ? 'Two' : `\`\`\`json\n{"score": ${item}}\n\`\`\``
    }
    if (!isEditor(request)) return 'x'
    result = [
      await use('write_file', { path: 'main.py', content: LIST }),
      await use('test_workflow', {}),
      await use('read_run', { step: 'rated' }),
      await use('edit_file', { path: 'main.py', old: ' + broken', new: '' }),
      await use('test_workflow', { from: 'total' }),
      await use('try_step', { step: 'rated', given: { items: ['x', 'y', 'z'] } }),
      await use('test_workflow', { from: 'nothing' }),
      await use('read_run'),
    ]
    return 'Built.'
  }, { trusts: true })
  hub.addWorkflow({ id: 'w', name: 'News' })
  await say('Build it', { chat: 'flow-w' })
  assert.match(result[1], /^ERROR The test failed[\s\S]*"log": "three of them[\s\S]*NameError: name 'broken' is not defined[\s\S]*rated = \[/)
  assert.match(result[2], /wrong shape: it is not JSON[\s\S]*"got": "This is one step/)
  assert.match(result[4], /^The test went through/)
  assert.deepEqual(asked.slice(0, 4).sort(), ['1', '2', '2', '3'])
  assert.equal(asked.length, 8)
  assert.match(result[5], /returned JSON[\s\S]*\[\{"score":1\},\{"score":2\},\{"score":3\}\]/)
  assert.match(result[6], /ERROR There is no step/)
  assert.match(result[7], /"startedBy": "editor"/)
  assert.equal(flows.runs.length, 1)
  assert.deepEqual([flows.runs[0].result, flows.runs[0].steps.rated.parts], ['6', undefined])
  assert.deepEqual(flows.memory('w'), {})
})

test('what a run remembers stays only when the run went well', async (t) => {
  let fail = true
  const { hub, flows } = space(t)(async () => {
    if (fail) throw new ChatError('model', 'No.')
    return '{"score": 1}'
  })
  hub.addWorkflow({ id: 'w', name: 'News' })
  await flows.write({ id: 'w', files: { 'main.py': LIST.replace(' + broken', '') } }, 'user')
  flows.start({ id: 'w', run: 'one' })
  await until(() => flows.runs[0].state === 'failed')
  assert.deepEqual([flows.memory('w'), flows.runs[0].steps.items.text], [{}, '["a", "b", "c"]'])
  fail = false
  flows.retry({ run: 'one' })
  await until(() => flows.runs[0].state !== 'working')
  assert.deepEqual([flows.runs[0].result, flows.memory('w').seen.length], ['3', 3])
  flows.start({ id: 'w', run: 'two' })
  await until(() => flows.runs[1]?.state === 'done')
  assert.equal(flows.runs[1].result, '0')
  flows.forget('w')
  assert.deepEqual(flows.memory('w'), {})
})

test('items that were done are not asked about again after a restart', async (t) => {
  const start = space(t)
  const asked = []
  let stuck = true
  const answer = async (request, _use, signal) => {
    const item = /Item (\d) of 3/.exec(request.messages.at(-1).text)[1]
    asked.push(item)
    if (item === '3' && stuck) await new Promise((resolve) => signal.addEventListener('abort', resolve))
    return '{"score": 1}'
  }
  const first = start(answer)
  first.hub.addWorkflow({ id: 'w', name: 'News' })
  await first.flows.write({ id: 'w', files: { 'main.py': LIST.replace(' + broken', '') } }, 'user')
  first.flows.start({ id: 'w', run: 'one' })
  await until(() => Object.keys(first.flows.runs[0].steps.rated.parts ?? {}).length === 2 && asked.length === 3)
  first.close()
  stuck = false
  const second = start(answer)
  await until(() => second.flows.runs[0].state !== 'working')
  assert.deepEqual([second.flows.runs[0].result, asked.sort()], ['3', ['1', '2', '3', '3']])
})

test('requests the editor has not started yet become one, and an answer in between says that more is coming', async (t) => {
  let release
  const woken = []
  const answers = []
  const { make, hub, calls } = space(t)(async (request, use) => {
    if (isWoken(request)) {
      woken.push(request.messages.at(-1).note)
      return 'Told.'
    }
    if (!isEditor(request)) {
      answers.push(await use('request_workflow_edit', { workflow: 'News', change: request.messages.at(-1).text }))
      return 'Asked.'
    }
    await new Promise((resolve) => { release = resolve })
    return 'ok'
  })
  await make([add('a'), link('start', 'a')])
  const heard = () => calls.filter(isEditor).map(({ messages }) => messages.at(-1))
  for (const [at, text] of ['weekends', 'noon', 'two'].entries()) {
    hub.send({ chat: 'c', agent: 'meldbot', message: { id: text, text } })
    await until(() => answers.length === at + 1 && !hub.snapshot().turns.c)
  }
  assert.match(answers[1], /got the request/)
  assert.match(answers[2], /both together and answer once/)
  release()
  await until(() => heard().length === 2 && woken.length === 1)
  assert.match(woken[0], /later request of yours[\s\S]*do not ask again/)
  assert.equal(heard()[1].text, 'noon\n\ntwo')
  assert.match(heard()[1].note, /2 requests[\s\S]*the later one counts/)
  release()
  await until(() => woken.length === 2)
  assert.doesNotMatch(woken[1], /later request of yours/)
  assert.equal(heard().length, 2)
})

test('the editor sees the beginning of a long result and reads the rest without a new try, and has fewer tries for a change', async (t) => {
  const code = `from meldbot import *

@step
def many(input):
    print("y" * 5000)
    return ["x" * 100] * 200
`
  let result
  let tries
  const { hub, calls, say } = space(t)(async (_request, use) => {
    if (!result) {
      await use('write_file', { path: 'main.py', content: code })
      result = [
        await use('try_step', { step: 'many' }),
        await use('read_try', { step: 'many', start: 3000 }),
        await use('read_try', { step: 'other' }),
        await use('edit_file', { path: 'main.py', old: '* 200', new: '* 100' }),
      ]
      return 'Built.'
    }
    tries = []
    for (let left = 16; left > 0; left--) tries.push(await use('try_step', { step: 'many' }))
    return 'Changed.'
  }, { trusts: true, contained: true })
  hub.addWorkflow({ id: 'w', name: 'News' })
  await say('Build', { chat: 'flow-w' })
  assert.match(result[0], /with 200 items[\s\S]*read_try with `start` 3000/)
  assert.ok(result[0].length < 5200)
  assert.match(result[1], /^Characters 3000 to 15000 of /)
  assert.match(result[2], /ERROR You have not tried/)
  assert.equal(result[3], 'Saved. The user sees it. The board is the same as before.')
  assert.equal(calls[0].place.browser, false)
  assert.match(calls[0].instructions, /no browser for you/)
  await say('Change', { chat: 'flow-w' })
  assert.deepEqual([tries.filter((one) => one.startsWith('ERROR')).length, tries.at(-1)], [1, 'ERROR No more tries in this reply.'])
})

test('a failed list item cancels its siblings and late replies cannot update progress', async () => {
  const late = Promise.withResolvers()
  const signals = []
  const progress = []
  const step = { id: 'rate', kind: 'agent', title: 'Rate' }
  await assert.rejects(askStep({
    plan: { steps: [step], links: [], code: { rate: { each: 'items' } } },
    run: { steps: { items: { state: 'done', json: true, text: '[1,2,3,4]' } } },
    step, newId: () => 'tag', signal: new AbortController().signal,
    onPart: parts => progress.push({ ...parts }),
    async ask(_, question, signal) {
      signals.push(signal)
      if (question.includes('Item 1 of 4')) throw new Error('failed item')
      return late.promise
    },
  }), /failed item/)
  assert.equal(signals.length, 3)
  assert.ok(signals.every(signal => signal.aborted))
  late.resolve({ text: 'late' })
  await pause(0)
  assert.deepEqual(progress, [{}])
})
