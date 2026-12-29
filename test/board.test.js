import assert from 'node:assert/strict'
import { test } from 'node:test'
import { applyOps, newWorkflow, tidy, SIZE } from '../core/flow.js'
import { ease, gripOf, paceFor, perform, poseAt, travelTime } from '../src/lib/flow/cursor.ts'
import { along, boundsOf, freeWay, into, linkCurve, linkId, linkPath, linkRoutes, outOf, stepAt } from '../src/lib/flow/geometry.ts'
import { difference, noHistory, record, redo, undo } from '../src/lib/flow/history.ts'
import { arrive, begin, grab, own, played, settle, upcoming } from '../src/lib/flow/show.ts'
import { linesAt, playOf, tokensOf } from '../src/lib/flow/typing.ts'
import { beside, between, fit, look, moveBy, pinch, sees, toBoard, toScreen, wheel, zoomAt } from '../src/lib/flow/view.ts'

const step = (id, more = {}) => ({ id, kind: 'agent', title: `Step ${id}`, text: `do ${id}`, agent: 'byte', x: 280, y: 0, ...more })
const add = (id, more) => ({ op: 'add', step: step(id, more) })
const link = (from, to, when) => ({ op: 'link', link: { from, to, ...(when && { when }) } })
const empty = newWorkflow({ id: 'w', name: 'News', now: 0 })
const board = applyOps(empty, [add('a'), add('c', { kind: 'check', x: 560 }), add('e', { kind: 'end', agent: undefined, x: 840 }), link('start', 'a'), link('a', 'c'), link('c', 'e', 'yes')])
const near = (a, b) => assert.ok(Math.hypot(a.x - b.x, a.y - b.y) < 0.01, `${JSON.stringify(a)} is not ${JSON.stringify(b)}`)

// ── Places and links ──

test('a link goes from the right edge to the left one, and each way out of a check has its own place', () => {
  const [from, to] = [outOf({ x: 0, y: 0 }), into({ x: 280, y: 120 })]
  assert.deepEqual([from, to], [{ x: 208, y: 44 }, { x: 280, y: 164 }])
  assert.ok(outOf({ x: 0, y: 0 }, 'yes').y < from.y && outOf({ x: 0, y: 0 }, 'no').y > from.y)
  const curve = linkCurve(from, to)
  near(along(curve, 0), from)
  near(along(curve, 1), to)
  assert.match(linkPath(from, to), /^M208 44C/)
  // Also backwards it leaves to the right and arrives from the left.
  const back = linkCurve(to, from)
  assert.ok(back[1].x > to.x && back[2].x < from.x)
  assert.equal(linkId({ from: 'a', to: 'b', when: 'no' }), 'a>b>no')
})

test('a direct dependency across two columns follows the empty slots in one continuous path', () => {
  const flow = applyOps(board, [link('start', 'e')])
  assert.equal(linkRoutes(flow), undefined)
  const clean = applyOps(flow, tidy(flow))
  const routes = linkRoutes(clean)
  const [start, a, check, end] = clean.steps
  const via = routes.get(clean.links.at(-1))
  assert.equal(routes.size, 1)
  assert.deepEqual(via.map(({ x }) => x), [a.x, check.x])
  assert.ok(via[0].y >= a.y + SIZE.height && via[1].y >= check.y + SIZE.height)
  const path = linkPath(outOf(start), into(end), via)
  assert.equal(path.match(/M/g).length, 1)
  for (const slot of via) assert.ok(path.includes(` ${slot.x} ${into(slot).y}H${outOf(slot).x}`))
  assert.ok(path.endsWith(` ${end.x} ${into(end).y}`))
})

test('steps are found by place, and a new link knows which way it can take', () => {
  assert.deepEqual(boundsOf(board.steps), { x: 0, y: 0, width: 840 + SIZE.width, height: SIZE.height })
  assert.deepEqual(boundsOf([]), { x: 0, y: 0, ...SIZE })
  assert.equal(stepAt(board.steps, { x: 300, y: 10 }).id, 'a')
  assert.equal(stepAt(board.steps, { x: 270, y: 10 }), undefined)
  assert.equal(stepAt(board.steps, { x: 270, y: 10 }, 16).id, 'a')
  const way = (id, on = board) => freeWay(on, on.steps.find((one) => one.id === id))
  assert.deepEqual([way('a'), way('c'), way('e')], [{}, { when: 'no' }, null])
  assert.equal(way('c', applyOps(board, [link('c', 'a2', 'no')].flatMap((op) => [add('a2', { y: 240 }), op]))), null)
})

// ── The view ──

test('zooming keeps the place under the pointer, and fingers keep both of theirs', () => {
  const view = { x: 100, y: 50, zoom: 1 }
  const point = { x: 300, y: 200 }
  const under = toBoard(view, point)
  near(toScreen(zoomAt(view, point, 1.4), under), point)
  assert.equal(zoomAt(view, point, 100).zoom, 1.75)
  assert.equal(zoomAt(view, point, 0.001).zoom, 0.25)
  const before = [{ x: 100, y: 100 }, { x: 200, y: 100 }]
  const after = [{ x: 90, y: 140 }, { x: 240, y: 140 }]
  const pinched = pinch(view, before, after)
  for (const at of [0, 1]) near(toScreen(pinched, toBoard(view, before[at])), after[at])
})

test('a mouse wheel zooms, a touchpad moves the board and a pinch zooms', () => {
  const view = { x: 0, y: 0, zoom: 1 }
  const at = { x: 10, y: 10 }
  const close = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-9, `${actual} is not ${expected}`)
  close(wheel(view, { deltaX: 0, deltaY: -100, deltaMode: 0, ctrlKey: false }, at).zoom, 1.05)
  close(wheel(view, { deltaX: 0, deltaY: 3, deltaMode: 1, ctrlKey: false }, at).zoom, 0.95)
  for (const [deltaY, deltaMode, expected] of [
    [-100, 0, 1.05],
    [100, 0, 0.95],
    [-66.6667, 0, 1.05],
    [66.6667, 0, 0.95],
    [-50, 0, 1.05],
    [3, 1, 0.95],
  ]) {
    close(wheel(view, { deltaX: 0, deltaY, deltaMode, ctrlKey: true }, at).zoom, expected)
  }
  assert.deepEqual(wheel(view, { deltaX: 4, deltaY: 7.5, deltaMode: 0, ctrlKey: false }, at), { x: -4, y: -7.5, zoom: 1 })
  const pinched = wheel(view, { deltaX: 0, deltaY: -4.2, deltaMode: 0, ctrlKey: true }, at).zoom
  assert.ok(pinched > 1 && pinched < 1.05)
  assert.deepEqual(moveBy(view, 5, 6), { x: 5, y: 6, zoom: 1 })
})

test('everything fits between the buttons and never gets larger than in reality', () => {
  const room = { top: 60, right: 20, bottom: 70, left: 20 }
  const size = { width: 600, height: 500 }
  const box = boundsOf(board.steps)
  const view = fit(box, size, room)
  assert.ok(view.zoom < 1 && sees(view, box, size, { ...room, left: 19, right: 19 }))
  assert.equal(fit({ x: 0, y: 0, width: 100, height: 50 }, size, room).zoom, 1)
  assert.ok(!sees({ x: 0, y: 0, zoom: 1 }, box, size, room))
  assert.deepEqual(between(view, { x: 0, y: 0, zoom: 1 }, 1), { x: 0, y: 0, zoom: 1 })
})

// ── Undo ──

const plain = ({ steps, links, name }) => ({ name, steps: steps.toSorted((a, b) => a.id.localeCompare(b.id)), links: links.map((one) => linkId(one)).toSorted() })

test('undo and redo bring back the files, and with the same files the name and the places', () => {
  const written = { ...board, files: { 'main.py': 'new', 'more.py': 'x' }, rev: 20 }
  assert.deepEqual(difference(written, board), [{ op: 'write', path: 'main.py', text: board.files['main.py'] }, { op: 'write', path: 'more.py', text: null }])
  assert.deepEqual(difference(board, written).map(({ path, text }) => [path, text]), [['main.py', 'new'], ['more.py', 'x']])
  const moved = applyOps(board, [{ op: 'rename', name: 'Letters' }, { op: 'move', id: 'a', x: 8, y: 400 }])
  const back = undo(record(noHistory, board), moved)
  const undone = applyOps(moved, back.ops)
  assert.deepEqual(plain(undone), plain(board))
  assert.deepEqual(plain(applyOps(undone, redo(back.history, undone).ops)), plain(moved))
})

test('one reply of an agent is undone in one go, and entries that change nothing are skipped', () => {
  const written = { ...empty, files: { 'main.py': 'new' } }
  let history = record(noHistory, empty, 'byte:1')
  history = record(history, written, 'byte:1')
  assert.deepEqual(history.past, [empty])
  history = record(record(history, written), written)
  assert.equal(history.past.length, 3)
  const { ops, history: left } = undo(history, written)
  assert.deepEqual(ops, [{ op: 'write', path: 'main.py', text: empty.files['main.py'] }])
  assert.equal(left.past.length, 0)
  assert.equal(undo(noHistory, board), null)
  assert.equal(redo(noHistory, board), null)
  assert.equal(redo({ past: [], future: [board] }, board), null)
})

// ── Code ──

test('a change of code is played line by line, and ends exactly with the new text', () => {
  const before = 'a\nb\nc\nd\n'
  const after = 'a\nB1\n  B2\nc\nd\ne\n'
  const play = playOf('main.py', before, after)
  assert.deepEqual(play.hunks, [{ at: 1, gone: ['b'], fresh: ['B1', '  B2'] }, { at: 4, gone: [], fresh: ['e'] }])
  const text = (time) => linesAt(play, time).map(({ text }) => text)
  assert.deepEqual(linesAt(play, 0).map(({ state }) => state), [undefined, 'gone', undefined, undefined])
  assert.deepEqual(text(play.time), ['a', 'B1', '  B2', 'c', 'd', 'e'])
  for (let time = 0; time < play.time; time += 10) assert.ok(linesAt(play, time).filter(({ caret }) => caret).length <= 1)
  assert.equal(playOf('main.py', before, before), null)
  assert.deepEqual(linesAt(playOf('x.py', '', 'one\n'), 1e6), [{ text: 'one', state: 'new' }])
  assert.deepEqual(linesAt(playOf('x.py', 'one\n', ''), 1e6), [])
  const long = playOf('main.py', '', 'a long line of code\n'.repeat(3000))
  assert.ok(long.time <= 6500)
})

test('code is colored without losing a letter, also in texts over many lines', () => {
  const lines = ['@step(retries=2)  # note', 'def go(input):', '    return """one', 'def not code', 'two""" + agent("x")', "x = 'it\\'s' + r\"\"\"a\"\"\""]
  const tokens = tokensOf(lines)
  assert.deepEqual(tokens.map((line) => line.map(({ text }) => text).join('')), lines)
  assert.deepEqual(tokens[3], [{ text: 'def not code', kind: 'string' }])
  assert.deepEqual(tokens[0].filter(({ kind }) => kind).map(({ kind }) => kind), ['step', 'number', 'note'])
  assert.ok(tokens[4].some(({ text, kind }) => text === 'agent' && kind === 'step'))
})

// ── What waits for the cursor ──

const edit = (rev, op, by = 'byte') => ({ rev, by, op })
const steps = (show) => show.board.steps.map(({ id }) => id)

test("an agent's edits wait in order, and in the end the screen shows the real board", () => {
  const ops = [add('x', { y: 200 }), link('a', 'x')]
  const truth = applyOps(board, ops)
  const edits = ops.map((op, at) => edit(board.rev + 1 + at, op))
  let show = arrive(begin(board, []), truth, edits)
  assert.equal(show.board, board)
  assert.equal(show.queue.length, 2)
  // The same news again changes nothing.
  assert.equal(arrive(show, truth, edits).queue.length, 2)
  show = played(show, upcoming(show))
  assert.deepEqual(steps(show), ['start', 'a', 'c', 'e', 'x'])
  assert.equal(show.board.links.length, 3)
  show = played(show, upcoming(show))
  assert.equal(show.board, truth)
  assert.equal(played(show, edits), show)
})

test('a device that missed something, or should stay still, shows the final board', () => {
  const truth = applyOps(board, [add('x', { y: 200 })])
  const late = arrive(begin(board, []), truth, [edit(board.rev + 3, add('x'))])
  assert.equal(late.board, truth)
  assert.equal(late.queue.length, 0)
  assert.equal(arrive(begin(board, []), truth, [edit(board.rev + 1, add('x'))], true).board, truth)
  const waiting = arrive(begin(board, []), truth, [edit(board.rev + 1, add('x'))])
  assert.equal(settle(waiting).board, truth)
  // After connecting again there are no edits, and the next one is still played.
  const again = arrive(begin(empty), board, undefined)
  assert.equal(arrive(again, truth, [edit(board.rev + 1, add('x'))]).queue.length, 1)
})

test('the user is never held up: own changes show at once and win over moves that wait', () => {
  const moves = [{ op: 'move', id: 'a', x: 280, y: 400 }, add('x', { y: 200 })]
  const agents = applyOps(board, moves)
  let show = arrive(begin(board, []), agents, moves.map((op, at) => edit(board.rev + 1 + at, op)))
  assert.equal(grab(show, 'c'), show)
  const mine = { op: 'move', id: 'a', x: 280, y: -200 }
  show = own(show, [mine])
  assert.equal(show.queue.length, 1)
  assert.equal(show.board.steps.find(({ id }) => id === 'a').y, -200)
  const truth = applyOps(agents, [mine])
  // The same change comes back from the server, and another one from a different device.
  const rename = { op: 'change', id: 'c', change: { title: 'Good?' } }
  const last = applyOps(truth, [rename])
  show = arrive(show, last, [...show.edits, edit(truth.rev, mine, 'user'), edit(last.rev, rename, 'user')])
  assert.equal(show.board.steps.find(({ id }) => id === 'a').y, -200)
  assert.equal(show.board.steps.find(({ id }) => id === 'c').title, 'Good?')
  assert.equal(show.queue.length, 1)
  // What no longer fits is skipped.
  show = own(show, [{ op: 'remove', id: 'nothing' }])
  assert.equal(played(show, upcoming(show)).board, last)
  assert.equal(own(begin(board), [mine]).board, board)
})

test('many moves in a row are made together', () => {
  const move = (id, by) => edit(1, { op: 'move', id, x: 0, y: 0 }, by)
  const queue = [move('a'), move('c'), move('e'), edit(4, add('x'))]
  assert.equal(upcoming({ queue }).length, 3)
  assert.equal(upcoming({ queue: queue.slice(0, 3) }).length, 3)
  assert.equal(upcoming({ queue: queue.slice(1) }).length, 1)
  assert.equal(upcoming({ queue: [move('a'), move('c'), move('e', 'luna')] }).length, 1)
  assert.deepEqual(upcoming({ queue: [] }), [])
})

// ── The cursor ──

const from = { x: 0, y: 0 }
const film = (op, on = board, more = []) => {
  const act = perform(on, [edit(1, op), ...more], from)
  return { act, poses: Array.from({ length: 101 }, (_, at) => poseAt(act, act.time * at / 100)) }
}

test('a new step is carried to its place, put down and then gets its title letter by letter', () => {
  const { act, poses } = film(add('x', { x: 280, y: 200 }))
  near(poses[0].at, from)
  assert.ok(poses[1].fresh && !poses[1].applied)
  const down = poses.find(({ applied }) => applied)
  assert.equal(down.typed.title, '')
  const titles = poses.flatMap(({ typed }) => (typed ? [typed.title] : []))
  assert.ok(new Set(titles).size > 4 && titles.every((title) => 'Step x'.startsWith(title)))
  assert.deepEqual({ ...poses.at(-1) }, { at: act.end, down: false, applied: true, done: true })
})

test('the cursor moves smoothly: it never jumps and stands still at both ends', () => {
  assert.deepEqual([ease(0), ease(1)], [0, 1])
  for (const op of [add('x', { x: 600, y: 400 }), { op: 'move', id: 'e', x: 0, y: 400 }, link('a', 'e'), { op: 'unlink', from: 'a', to: 'c' }, { op: 'remove', id: 'c' }]) {
    const { act, poses } = film(op)
    const far = poses.slice(1).map(({ at }, index) => Math.hypot(at.x - poses[index].at.x, at.y - poses[index].at.y))
    assert.ok(Math.max(...far) < 60, `${op.op} jumps by ${Math.max(...far)}`)
    assert.ok(far[0] < 1)
    // Nothing is taken back once it is done.
    assert.ok(poses.every(({ applied }, at) => at === 0 || applied || !poses[at - 1].applied))
    assert.ok(act.time < 2500)
  }
})

test('a step in the hand goes with it, and with many the others go along', () => {
  const op = { op: 'move', id: 'a', x: 280, y: 400 }
  const { poses } = film(op)
  const held = poses.filter(({ carried }) => carried)
  assert.ok(held.length > 10 && held.every(({ down }) => down))
  near(gripOf(held.at(-1).carried.a), held.at(-1).at)
  const { poses: all } = film(op, board, [edit(2, { op: 'move', id: 'c', x: 560, y: 200 }), edit(3, { op: 'move', id: 'gone', x: 0, y: 0 })])
  const last = all.findLast(({ carried }) => carried).carried
  assert.deepEqual(Object.keys(last), ['a', 'c'])
  assert.ok(last.c.y > 150)
})

test('links are pulled, removed steps shrink, and texts are typed', () => {
  const pulled = film(link('a', 'e')).poses.filter(({ pull }) => pull)
  near(pulled[0].pull.from, outOf(board.steps[1]))
  near(pulled.at(-1).pull.to, pulled.at(-1).at)
  assert.ok(film({ op: 'remove', id: 'c' }).poses.some(({ leaving }) => leaving === 'c'))
  const change = (change) => film({ op: 'change', id: 'a', change }).poses.flatMap(({ typed }) => (typed ? [typed] : []))
  assert.ok(change({ title: 'Read' }).some(({ title }) => title === 'Re'))
  assert.ok(change({ title: 'Step a', text: 'read all' }).some(({ text }) => text === 'read'))
  assert.deepEqual(change({ agent: 'luna' }), [])
  assert.ok(film({ op: 'unlink', from: 'c', to: 'e', when: 'yes' }).act.time > 0)
})

test('there is nothing to see in a new name or in what is not on the board', () => {
  const nothing = [{ op: 'rename', name: 'x' }, { op: 'move', id: 'a', x: 280, y: 0 }, { op: 'move', id: 'gone', x: 0, y: 0 }, { op: 'remove', id: 'gone' }, { op: 'change', id: 'gone', change: {} }, link('a', 'gone'), { op: 'unlink', from: 'a', to: 'gone' }]
  for (const op of nothing) assert.equal(perform(board, [edit(1, op)], from), null)
})

test('the more waits, the faster it goes, so even a large change takes a few seconds', () => {
  assert.equal(paceFor(1), 1)
  assert.ok(paceFor(20) < 0.2)
  let time = 0
  for (let left = 40; left > 0; left--) time += perform(board, [edit(1, add('x', { x: 280 * (left % 5), y: 400 }))], from, paceFor(left)).time
  assert.ok(time < 20_000, `40 changes take ${time} ms`)
  assert.equal(travelTime(from, from), 0)
  assert.equal(travelTime(from, { x: 90000, y: 0 }), 760)
})

test('the view shows all steps, or the place that matters when they would be too small to read', () => {
  const size = { width: 800, height: 600 }
  const room = { top: 0, right: 0, bottom: 0, left: 0 }
  const few = { x: 0, y: 0, width: 400, height: 88 }
  assert.deepEqual(look(few, size, room, { x: 0, y: 0 }), fit(few, size, room))
  const many = { x: 0, y: 0, width: 2000, height: 88 }
  assert.deepEqual(toScreen(look(many, size, room, { x: 1500, y: 44 }), { x: 1500, y: 44 }), { x: 400, y: 300 })
  assert.deepEqual(look(many, size, room, { x: 1500, y: 44 }, 0.3), fit(many, size, room), 'the caller may accept smaller steps')
})

test('the view moves only when there is no space for the panel of a step', () => {
  const room = { top: 60, right: 40, bottom: 80, left: 40 }
  const step = { x: 0, y: 0, width: 208, height: 88 }
  const wide = { x: 100, y: 200, zoom: 1 }
  assert.equal(beside(wide, step, { width: 800, height: 600 }, room, 312, false), wide, 'on the right')
  const right = { x: 340, y: 200, zoom: 1 }
  assert.equal(beside(right, step, { width: 560, height: 600 }, room, 312, false), right, 'on the left')
  const moved = beside({ x: 200, y: 200, zoom: 1 }, step, { width: 560, height: 600 }, room, 312, false)
  assert.equal(moved.x + step.width + 312, 560)
  const narrow = { width: 375, height: 800 }
  const phone = beside({ x: 40, y: 500, zoom: 1 }, step, narrow, room, 496, true)
  assert.ok(phone.y >= room.top && phone.y + step.height <= 800 - 496)
  assert.equal(beside(phone, step, narrow, room, 496, true), phone)
})
