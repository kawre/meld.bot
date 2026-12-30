import assert from 'node:assert/strict'
import { once } from 'node:events'
import { mkdtempSync, existsSync } from 'node:fs'
import { rm } from 'node:fs/promises'
import { createServer } from 'node:http'
import os from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import { createPipeline } from '../server/pipeline.js'
import { freshHome, space, taskOf, until } from './flow-space.js'

const pipeline = createPipeline({ home: freshHome() })
const NEWS = `from meldbot import *

FEED = "https://example.com"
start("Topic")

@step(retries=2)
def fetch(input):
    print("noise")
    return {"topic": input, "items": [1, 2]}

@step
def count(fetch):
    return len(fetch["items"])

good = check("Enough?", "Is it enough?", after=count)
summary = agent("Write summary", prompt="Summarize " + FEED, by="luna", after=good.yes)
more = ask("More", "What else?", after=good.no)
result = end("Result", after=[summary, more])
`

test('main.py is read as a board without running it', async () => {
  const { steps, links } = await pipeline.plan({ 'main.py': `${NEWS}\nraise SystemExit("ran")\n` })
  assert.deepEqual(steps.map(({ id, kind }) => `${id}:${kind}`), ['start:start', 'fetch:script', 'count:script', 'good:check', 'summary:agent', 'more:ask', 'result:end'])
  assert.deepEqual(links.map(({ from, to, when }) => [from, to, when].filter(Boolean).join(' ')), ['start fetch', 'fetch count', 'count good', 'good summary yes', 'good more no', 'summary result', 'more result'])
  assert.deepEqual([steps[0].text, steps[1].retries, steps[1].takes, steps[4].agent, steps[4].text, steps[4].title], ['Topic', 2, ['input'], 'meldbot', 'Summarize https://example.com', 'Write summary'])
  assert.match(steps[1].text, /^@step\(retries=2\)\ndef fetch/)
})

test('the example the editor learns from is a real workflow, and the next run knows what the last one told', async (t) => {
  let guide = ''
  const box = space(t)(async (request) => {
    guide ||= request.instructions
    return 'Done.'
  })
  box.hub.addWorkflow({ id: 'f', name: 'News', owner: 'meldbot' })
  const { chat } = box.flows.list[0]
  box.hub.send({ chat, message: { id: 'q', text: 'Make it' } })
  await until(() => guide)
  const code = /\n(from meldbot import \*\n[\s\S]*?)\n\n- start\(text\)/.exec(guide)[1]
  const files = { 'main.py': code }
  const { error, steps, links } = await pipeline.plan(files)
  assert.equal(error, undefined)
  assert.deepEqual(steps.map(({ id }) => id), ['start', 'news', 'told', 'pick', 'best', 'stories', 'summary', 'remember', 'result'])
  assert.deepEqual(links.filter(({ to }) => to === 'summary').map(({ from }) => from).sort(), ['stories', 'told'])

  let items = []
  const server = createServer((request, response) => {
    const { address, port } = server.address()
    if (request.url === '/rss') return response.end(`<rss><channel><title>News</title>${items.map((n) => `<item><title>Title ${n}</title><link>http://${address}:${port}/${n}</link><description>Lead ${n}</description></item>`).join('')}</channel></rss>`)
    if (request.url === '/1') return response.writeHead(404).end()
    response.setHeader('content-type', 'text/html').end(`<p>${'Long text. '.repeat(50)}Figure ${request.url.slice(1)} at the end.</p>`)
  }).listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => server.close())

  const asked = []
  const next = space(t)(async (request) => {
    const task = taskOf(request)
    const { text } = request.messages.at(-1)
    asked.push({ task, text })
    if (task === 'Write report') return `Report ${asked.length}`
    return JSON.stringify([...text.matchAll(/"title": "Title (\d)"[\s\S]*?"n": (\d+)/g)].map(([, title, n]) => ({ matter: `Matter ${title}.`, items: [Number(n), 99], score: title === '8' ? 3 : 10 - Number(title) / 10 })))
  })
  next.hub.addWorkflow({ id: 'w', name: 'News', owner: 'meldbot' })
  await next.flows.write({ id: 'w', files: { 'main.py': code.replace('https://example.com/rss', `http://127.0.0.1:${server.address().port}/rss`) } }, 'user')
  const run = async (id) => {
    asked.length = 0
    next.flows.start({ id: 'w', run: id, input: '' }, 'user')
    const { state, result, steps: done } = await next.ended(id)
    assert.equal(state, 'done', JSON.stringify(done))
    return result ?? ''
  }

  assert.equal(await run('none'), '')
  assert.equal(asked.length, 0)

  items = [1, 2, 3, 4, 5, 6, 7, 8]
  assert.equal(await run('first'), 'Report 2')
  assert.deepEqual(asked.map(({ task }) => task), ['Choose matters', 'Write report'])
  assert.match(asked[0].text, /"text": "Lead 2"/)
  assert.match(asked[1].text, /"text": "Lead 1"[\s\S]*Figure 2 at the end[\s\S]*Figure 6 at the end/)
  assert.doesNotMatch(asked[1].text, /Figure [78]|one of them/)

  assert.equal(await run('second'), 'Report 2')
  assert.match(asked[0].text, /Matter 1\.[\s\S]*Matter 6\./)
  assert.doesNotMatch(asked[0].text, /Title [1234568]/)
  assert.match(asked[1].text, /Figure 7 at the end/)

  assert.equal(await run('third'), '')
  assert.equal(asked.length, 0)
})

test('a mistake says what is wrong and where', async () => {
  const wrong = async (text, files = {}) => pipeline.plan({ 'main.py': `from meldbot import *\n${text}`, ...files })
  const cases = [
    ['def x(:', /invalid syntax/, 2],
    ['a = agent("A", "x", after=later)', /names of steps written above/, 2],
    ['for n in range(3):\n    agent("A", "x")', /top level/, 3],
    ['a = agent("A", "x", color="red")', /no option 'color'/, 2],
    ['c = check("C", "x?")\nb = agent("B", "x", after=c)', /c\.yes or c\.no/, 3],
    ['c = check("C", "x?")\nb = agent("B", "x")', /after=/, 3],
    ['@step\ndef a(nothing):\n    pass', /no step above/, 3],
    ['a = agent("A", input())', /without running/, 2],
  ]
  const answers = await Promise.all(cases.map(([text]) => wrong(text)))
  for (const [at, [text, message, line]] of cases.entries()) {
    assert.match(answers[at].error ?? '', message, text)
    assert.equal(answers[at].line, line, text)
  }
  assert.equal((await wrong('', { 'lib/feeds.py': 'def' })).path, 'lib/feeds.py')
})

test('a step runs in the folder of its run, passes data on and says where it failed', async (t) => {
  const home = mkdtempSync(path.join(os.tmpdir(), 'meldbot-pipeline-'))
  const before = { HOME: process.env.HOME, USERPROFILE: process.env.USERPROFILE }
  Object.assign(process.env, { HOME: home, USERPROFILE: home })
  t.after(async () => {
    for (const [name, value] of Object.entries(before)) value === undefined ? delete process.env[name] : (process.env[name] = value)
    await rm(home, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 })
  })
  const files = {
    'main.py': 'from meldbot import *\nfrom lib.words import loud\n\n@step\ndef save(input):\n    print("noise")\n    open("kept.txt", "w").write(input)\n    return loud(input)\n\n@step\ndef load(save):\n    return {"save": save, "file": open("kept.txt").read()}\n\n@step\ndef broken():\n    left = 1\n    return left / 0\n',
    'lib/words.py': 'def loud(text):\n    return text.upper() + "!"\n',
  }
  const pipeline = createPipeline()
  const run = (step, given = {}) => pipeline.step({ workflow: 'w', run: 'r1', files, step, given })
  assert.deepEqual(await run('save', { input: 'żółw' }), { text: 'ŻÓŁW!', log: 'noise' })
  assert.deepEqual(await run('load', { save: 'x' }), { text: '{"save": "x", "file": "żółw"}', json: true })
  await assert.rejects(run('broken'), (error) => {
    assert.match(error.message, /ZeroDivisionError: division by zero \(main\.py, line 17\)/)
    assert.match(error.log, /^main\.py, line 17, in broken: return left \/ 0\nZeroDivisionError: division by zero\n  left = 1$/)
    return true
  })
  assert.equal(await pipeline.log({ workflow: 'w', run: 'r1', step: 'save' }), 'noise')
  assert.ok(existsSync(path.join(home, 'workflows/w/r1/kept.txt')))
  await pipeline.clean('w', [])
  assert.ok(!existsSync(path.join(home, 'workflows/w/r1')))
})

test('agents answer about each item and in a shape, and the board follows', async () => {
  const code = 'from meldbot import *\n@step\ndef items():\n    return [1]\nrated = agent("Rate", "Rate it", each=items, returns={"score": 1})\n'
  const { steps, links } = await pipeline.plan({ 'main.py': code })
  assert.deepEqual([steps[2].each, steps[2].returns, links.at(-1)], ['items', { score: 1 }, { from: 'items', to: 'rated' }])
  const [wrong, shape] = await Promise.all([pipeline.plan({ 'main.py': code.replace('each=items', 'each=[1]') }), pipeline.plan({ 'main.py': code.replace('{"score": 1}', '"text"') })])
  assert.match(wrong.error, /`each` takes the name/)
  assert.match(shape.error, /`returns` is an example/)
})

test('steps have tools for the web and remember things', async (t) => {
  let calls = 0
  const today = new Date().toUTCString()
  const server = createServer((request, response) => {
    if (request.url === '/page') return response.setHeader('content-type', 'text/html; charset=utf-8').end('<title>Żółw</title><nav>Menu</nav><p>One <b>two</b></p><script>x</script><a href="/next">More</a>')
    if (request.url === '/rss') return response.end(`<rss><channel><title>News</title><item><title>Old</title><link>/old</link><pubDate>Mon, 01 Jan 2001 00:00:00 GMT</pubDate></item><item><title>New</title><link>/new</link><description>&lt;p&gt;Text&lt;/p&gt;</description><pubDate>${today}</pubDate></item></channel></rss>`)
    if (request.url === '/atom') return response.end('<feed xmlns="http://www.w3.org/2005/Atom"><title>Atom</title><entry><title>A</title><link rel="self" href="/self"/><link href="/a"/><updated>2026-01-01T00:00:00.123Z</updated></entry></feed>')
    if (request.url === '/shaky' && ++calls === 1) return response.writeHead(503).end()
    if (request.url === '/shaky') return response.end('{"ok": true}')
    response.writeHead(404).end()
  })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  t.after(() => server.close())
  const files = { 'main.py': `from meldbot import *
URL = "http://127.0.0.1:${server.address().port}"

@step
def web():
    page = get(URL + "/page")
    return {"title": page.title, "words": page.words, "links": page.links[0]["url"] == URL + "/next", "ok": get(URL + "/shaky").json()["ok"],
            "rss": [(one["title"], one["text"], one["url"] == URL + "/new") for one in feed(URL + "/rss", hours=24)], "atom": [one["url"] == URL + "/a" for one in feed(URL + "/atom")]}

@step
def many():
    return parallel(lambda one: 6 // one, [1, 0, 2])

@step
def gone():
    return get(URL + "/none").text

@step
def notes():
    memory.set("count", memory.get("count", 0) + 1)
    return memory.fresh([{"id": 1}, {"id": 2}, {"id": 1}], key="id")

@step
def some():
    return memory.fresh(iter(["a", "b", "c", "c"]), limit=2)
` }
  const run = (step, memory) => pipeline.step({ workflow: 'web', run: step, files, step, given: {}, memory })
  const [web, many, gone, first] = await Promise.all([run('web'), run('many'), run('gone').catch((error) => error), run('notes')])
  assert.deepEqual(JSON.parse(web.text), { title: 'Żółw', words: 'One two\nMore', links: true, ok: true, rss: [['New', 'Text', true]], atom: [true] })
  assert.match(web.log, /answered 503 [\s\S]*Trying again/)
  assert.equal(many.text, '[6, 3]')
  assert.match(many.log, /Skipped 0: ZeroDivisionError/)
  assert.match(gone.message, /\/none answered 404/)
  assert.deepEqual([JSON.parse(first.text), first.memory.count, first.memory.seen.length], [[{ id: 1 }, { id: 2 }], 1, 2])
  const second = await run('notes', first.memory)
  assert.deepEqual([second.text, second.memory.count], ['[]', 2])
  const some = await run('some')
  assert.equal(some.text, '["a", "b"]')
  assert.match(some.log, /2 of 4 are new, 1 more wait/)
  assert.equal((await run('some', some.memory)).text, '["c"]')
})
