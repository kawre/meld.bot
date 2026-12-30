// The rules of workflows, shared by the server and every device.
import assert from 'node:assert/strict'
import { afterEach, test } from 'node:test'
import { applyOp, applyOps, GAP, GRID, latestRuns, newRun, newWorkflow, place, problems, redraw, SIZE, tidy } from '../core/flow.js'
import { fromServer, setLanguage } from '../src/i18n/index.ts'

afterEach(() => setLanguage('en'))

const empty = () => newWorkflow({ id: 'w', name: 'News', now: 1 })
const add = (id, kind = 'agent', more = {}) => ({ op: 'add', step: { id, kind, title: id, text: 'Do it', x: 0, y: 0, ...more } })
const link = (from, to, when) => ({ op: 'link', link: { from, to, ...(when && { when }) } })
const chain = () => applyOps(empty(), [add('a'), link('start', 'a'), add('b'), link('a', 'b')])
function failing(workflow, ...ops) {
  const before = JSON.stringify(workflow)
  let caught
  assert.throws(() => applyOps(workflow, ops), (error) => (caught = error.message) && Boolean(error.code))
  assert.equal(JSON.stringify(workflow), before, 'the old version stays as it was')
  return caught
}

test('a new workflow has its start and the id of its chat, and every operation makes one version', () => {
  const made = empty()
  assert.deepEqual([made.steps.map(({ kind }) => kind), made.rev, made.chat], [['start'], 0, 'flow-w'])
  assert.equal(chain().rev, 4)
  assert.equal(applyOp(made, { op: 'rename', name: '  Other \n name ' }).name, 'Other name')
  assert.throws(() => newWorkflow({ id: 'w', name: ' ', now: 1 }), /needs a name/)
  assert.throws(() => newWorkflow({ id: 'x'.repeat(51), name: 'a', now: 1 }))
})

test('a step is saved clean: on the grid, with only the known fields, without a former agent', () => {
  const next = applyOps(empty(), [add('a', 'agent', { title: ' A  b ', x: 13, y: -3, extra: 1, agent: 'byte' }), add('q', 'ask')])
  assert.deepEqual(next.steps.slice(1), [
    { id: 'a', kind: 'agent', title: 'A b', text: 'Do it', x: 16, y: 0 },
    { id: 'q', kind: 'ask', title: 'q', text: 'Do it', x: 0, y: 0 },
  ])
  assert.equal(applyOp(next, { op: 'move', id: 'a', x: 101, y: 7 }).steps[1].x, 104)
})

test('what is not allowed says why and changes nothing', () => {
  const flow = applyOps(chain(), [add('c', 'check'), link('b', 'c'), add('e', 'end'), link('c', 'e', 'yes')])
  const cases = [
    [/Invalid/, add('s2', 'start')],
    [/already on the board/, add('a')],
    [/needs a title/, add('n', 'agent', { title: ' ' })],
    [/40 characters/, add('n', 'agent', { title: 'x'.repeat(41) })],
    [/4000 characters/, add('n', 'agent', { text: 'x'.repeat(4001) })],
    [/Invalid data/, add('n', 'agent', { x: NaN })],
    [/Invalid data/, add('n', 'agent', { text: 5 })],
    [/Invalid data/, { op: 'assign', id: 'a' }],
    [/Invalid data/, { op: 'assign', id: 'a', job: { provider: '', model: '' } }],
    [/Invalid data/, { op: 'assign', id: 'a', job: { provider: 'b', model: 5 } }],
    [/no longer exists/, { op: 'assign', id: 'zzz', job: null }],
    [/No model works/, { op: 'assign', id: 'start', job: { provider: 'b', model: '' } }],
    [/Invalid data/, { op: 'explode' }],
    [/Invalid data/, null],
    [/cannot be removed/, { op: 'remove', id: 'start' }],
    [/no longer exists/, { op: 'remove', id: 'zzz' }],
    [/no longer exists/, { op: 'move', id: 'zzz', x: 0, y: 0 }],
    [/circle/, link('b', 'a')],
    [/circle/, link('a', 'a')],
    [/lead to the start/, link('a', 'start')],
    [/follow an end/, link('e', 'a')],
    [/already connected/, link('a', 'b')],
    [/for yes or for no/, link('c', 'e')],
    [/Only a check/, link('start', 'b', 'yes')],
    [/one way for yes/, add('n'), link('c', 'n', 'yes')],
    [/not connected/, { op: 'unlink', from: 'start', to: 'b' }],
    [/exactly one start/, { op: 'change', id: 'a', change: { kind: 'start' } }],
    [/exactly one start/, { op: 'change', id: 'start', change: { kind: 'agent' } }],
    [/follow an end/, { op: 'change', id: 'a', change: { kind: 'end' } }],
    [/Invalid data/, { op: 'change', id: 'a', change: { kind: 'magic' } }],
    [/80 characters/, { op: 'rename', name: 'x'.repeat(81) }],
  ]
  for (const [why, ...ops] of cases) assert.match(failing(flow, ...ops), why)
  const full = applyOps(empty(), Array.from({ length: 39 }, (_, at) => add(`s${at}`)))
  assert.match(failing(full, add('more')), /at most 40 steps/)
})

test('removing a step takes its links along, and changing its kind keeps the links valid', () => {
  assert.deepEqual(applyOp(chain(), { op: 'remove', id: 'a' }).links, [])
  const fork = applyOps(chain(), [add('c'), link('a', 'c')])
  const check = applyOp(fork, { op: 'change', id: 'a', change: { kind: 'check', text: 'Good?' } })
  assert.deepEqual(check.links, [{ from: 'start', to: 'a' }, { from: 'a', to: 'b', when: 'yes' }, { from: 'a', to: 'c', when: 'no' }])
  const both = applyOps(check, [{ op: 'unlink', from: 'a', to: 'c', when: 'no' }, link('a', 'b', 'no')])
  const back = applyOp(both, { op: 'change', id: 'a', change: { kind: 'agent' } })
  assert.deepEqual(back.links, [{ from: 'start', to: 'a' }, { from: 'a', to: 'b' }])
  assert.match(failing(applyOps(fork, [add('d'), link('a', 'd')]), { op: 'change', id: 'a', change: { kind: 'check' } }), /one way for yes/)
})

test('a step keeps its own account when the code around it changes, and null brings back the one of Meld Bot', () => {
  const job = { provider: 'b', model: 'b2', effort: 'high' }
  const flow = applyOp(chain(), { op: 'assign', id: 'a', job: { ...job, extra: 1 } })
  assert.deepEqual(flow.steps[1].job, job)
  const plan = { steps: [flow.steps[0], { id: 'a', kind: 'agent', title: 'New', text: 'Other' }, { id: 'c', kind: 'agent', title: 'c', text: 'x' }], links: [{ from: 'start', to: 'a' }, { from: 'a', to: 'c' }] }
  const redrawn = applyOps(flow, redraw(flow, plan))
  assert.deepEqual(redrawn.steps.map(({ id, title, job }) => [id, title, job]), [['start', 'Start', undefined], ['a', 'New', job], ['c', 'c', undefined]])
  assert.equal('job' in applyOp(redrawn, { op: 'assign', id: 'a', job: null }).steps[1], false)
  const end = applyOp(empty(), add('e', 'end'))
  assert.deepEqual(applyOp(end, { op: 'assign', id: 'e', job }).steps[1].job, job, 'a model words this result')
})

const apart = (steps) => steps.every((a, at) => steps.slice(at + 1).every((b) =>
  Math.abs(a.x - b.x) >= SIZE.width + GAP.x || Math.abs(a.y - b.y) >= SIZE.height + GAP.y))

test('a new step gets a free spot after the one it follows', () => {
  let flow = empty()
  assert.deepEqual(place(flow, { after: ['start'] }), { x: 280, y: 0 })
  for (const id of ['a', 'b', 'c', 'd']) flow = applyOps(flow, [add(id, 'agent', place(flow, { after: ['start'] })), link('start', id)])
  assert.ok(flow.steps.slice(1).every(({ x }) => x === 280))
  assert.ok(apart(flow.steps))
  assert.deepEqual(place(flow, { id: 'a' }), { x: 280, y: 0 })
  assert.equal(place(flow, {}).x, 560, 'a step that follows nothing stands at the end')
  assert.deepEqual(place({ ...flow, steps: [] }, {}), { x: 0, y: 0 })
})

test('tidying puts steps in columns without overlapping, leaves the start in place and has nothing to do twice', () => {
  const messy = applyOps(empty(), [
    { op: 'move', id: 'start', x: 80, y: 40 },
    add('a'), add('b'), add('c', 'check'), add('d'), add('e', 'end'), add('alone'),
    link('start', 'a'), link('start', 'b'), link('a', 'c'), link('b', 'c'), link('c', 'e', 'no'), link('c', 'd', 'yes'), link('d', 'e'),
  ])
  const clean = applyOps(messy, tidy(messy))
  const at = Object.fromEntries(clean.steps.map(({ id, x, y }) => [id, { x, y }]))
  assert.deepEqual(at.start, { x: 80, y: 40 })
  assert.deepEqual(['a', 'b', 'c', 'd', 'e'].map((id) => (at[id].x - 80) / 280), [1, 1, 2, 3, 4])
  assert.ok(apart(clean.steps))
  assert.ok(clean.steps.every(({ x, y }) => x % GRID === 0 && y % GRID === 0))
  assert.ok(at.d.y < at.c.y, 'yes goes above the way that skips a column')
  assert.deepEqual(tidy(clean), [])
  assert.deepEqual(tidy({ ...clean, steps: [] }), [])
})

test('problems name the step and what to do, and disappear when it can run', () => {
  assert.deepEqual(problems(empty()), [{ text: 'Add at least one step between the start and the end.' }])
  const agents = { meldbot: { ready: true } }
  const bad = applyOps(empty(), [
    add('a', 'agent', { text: '' }), add('c', 'check', { text: '' }), add('q', 'ask', { text: '' }), add('g'),
    link('start', 'a'), link('start', 'c'), link('start', 'q'),
  ])
  const found = problems(bad, agents)
  assert.deepEqual(found.map(({ step }) => step), ['a', 'c', 'c', 'q', 'g'])
  assert.deepEqual(problems(chain(), agents), [])
  const unready = problems(chain(), { meldbot: { ready: false } })
  assert.deepEqual(unready.map(({ step }) => step), ['a', 'b'])
  setLanguage('pl')
  for (const { text } of [...found, ...unready, ...problems(empty())]) assert.notEqual(fromServer(text), text, text)
})

test('a run starts with every step waiting, and only the latest runs of each workflow stay', () => {
  const run = newRun(chain(), { run: 'r', input: 'x', now: 5 })
  assert.deepEqual(run.steps, { start: { state: 'waiting' }, a: { state: 'waiting' }, b: { state: 'waiting' } })
  const many = [7, 3, 1, 2, 4, 6, 5].map((startedAt) => ({ ...run, id: `r${startedAt}`, startedAt }))
  assert.deepEqual(latestRuns([...many, { ...run, id: 'other', workflow: 'v', startedAt: 0 }]).map(({ id }) => id), ['other', 'r3', 'r4', 'r5', 'r6', 'r7'])
})
