import assert from 'node:assert/strict'
import { test } from 'node:test'
import { nextAt, readTiming } from '../core/schedule.js'
import { createScheduler, LATE } from '../core/scheduler.js'
import { ChatError } from '../core/ports.js'
import { managed, placeOf, readClock, rhythm, toggleDay } from '../src/lib/schedules.ts'

const at = (text) => Date.parse(text)
const iso = (time) => new Date(time).toISOString()
const daily = { every: 'day', time: '08:00', days: [1, 2, 3, 4, 5, 6, 7], zone: 'Europe/Warsaw' }
const next = (timing, after) => iso(nextAt({ ...daily, ...timing }, at(after)))

test('the next time follows the clock of the chosen zone', () => {
  assert.equal(next({}, '2026-12-24T06:59:59Z'), '2026-12-24T07:00:00.000Z')
  assert.equal(next({}, '2026-12-24T07:00:00Z'), '2026-12-25T07:00:00.000Z')
  assert.equal(next({ zone: 'America/New_York' }, '2026-12-24T07:00:00Z'), '2026-12-24T13:00:00.000Z')
  assert.equal(next({ zone: 'Asia/Tokyo' }, '2026-12-24T22:59:00Z'), '2026-12-24T23:00:00.000Z')
  assert.equal(next({ days: [1] }, '2026-12-24T12:00:00Z'), '2026-12-28T07:00:00.000Z')
  assert.equal(next({ days: [4] }, '2026-12-24T12:00:00Z'), '2026-12-31T07:00:00.000Z')
})

test('a change of the clocks keeps the hour, and an hour that does not exist moves on', () => {
  assert.equal(next({}, '2026-03-28T12:00:00Z'), '2026-03-29T06:00:00.000Z')
  assert.equal(next({}, '2026-10-24T12:00:00Z'), '2026-10-25T07:00:00.000Z')
  assert.equal(next({ time: '02:30' }, '2026-03-28T12:00:00Z'), '2026-03-29T01:30:00.000Z')
  const first = nextAt({ ...daily, time: '02:30' }, at('2026-10-24T12:00:00Z'))
  assert.equal(iso(nextAt({ ...daily, time: '02:30' }, first)), '2026-10-26T01:30:00.000Z')
})

test('every hour means the same minute, also in zones shifted by half an hour, and only on the chosen days', () => {
  const hourly = { every: 'hour', time: '00:15' }
  assert.equal(next(hourly, '2026-12-24T06:14:59Z'), '2026-12-24T06:15:00.000Z')
  assert.equal(next(hourly, '2026-12-24T06:15:00Z'), '2026-12-24T07:15:00.000Z')
  assert.equal(next({ ...hourly, zone: 'Asia/Kolkata' }, '2026-12-24T06:00:00Z'), '2026-12-24T06:45:00.000Z')
  assert.equal(next({ ...hourly, days: [1] }, '2026-12-24T06:00:00Z'), '2026-12-27T23:15:00.000Z')
})

test('every few hours means the same hours each day, counted from the given one', () => {
  const four = { every: 'hour', hours: 4, time: '10:15' }
  const runs = (timing, after, count) => Array.from({ length: count }, () => (after = next(timing, after)))
  assert.deepEqual(runs(four, '2026-12-24T06:00:00Z', 6), ['2026-12-24T09:15:00.000Z', '2026-12-24T13:15:00.000Z', '2026-12-24T17:15:00.000Z', '2026-12-24T21:15:00.000Z', '2026-12-25T01:15:00.000Z', '2026-12-25T05:15:00.000Z'])
  assert.deepEqual(runs({ ...four, days: [1] }, '2026-12-28T20:00:00Z', 2), ['2026-12-28T21:15:00.000Z', '2027-01-04T01:15:00.000Z'])
  assert.deepEqual(runs({ ...four, time: '00:00' }, '2026-03-28T22:00:00Z', 3), ['2026-03-28T23:00:00.000Z', '2026-03-29T02:00:00.000Z', '2026-03-29T06:00:00.000Z'])
  assert.deepEqual(runs({ ...four, time: '00:00' }, '2026-10-24T21:00:00Z', 3), ['2026-10-24T22:00:00.000Z', '2026-10-25T03:00:00.000Z', '2026-10-25T07:00:00.000Z'])
  assert.equal(readTiming({ ...daily, ...four }).hours, 4)
  assert.equal('hours' in readTiming({ ...daily, hours: 4 }), false)
  assert.equal('hours' in readTiming({ ...daily, ...four, hours: 1 }), false)
  const said = (more) => rhythm({ ...daily, ...four, ...more })
  assert.deepEqual([said(), said({ hours: 1 }), said({ every: 'day' })], ['Every 4 hours, from 02:15', 'Every hour, at minute 15', 'Every day, 10:15'])
})

test('wrong timing is refused', () => {
  for (const wrong of [{ every: 'year' }, { every: 'hour', hours: 5 }, { every: 'hour', hours: '4' }, { time: '8:00' }, { time: '24:00' }, { time: 8 }, { days: [] }, { days: [0] }, { days: 'all' }, { zone: 'Mars/Base' }, { zone: 1 }]) {
    assert.throws(() => readTiming({ ...daily, ...wrong }), ChatError, JSON.stringify(wrong))
  }
  assert.deepEqual(readTiming({ ...daily, days: [7, 1, 1] }).days, [1, 7])
  assert.deepEqual([readClock('8:05'), readClock(' 08.30 '), readClock('soon')], ['08:05', '08:30', 'soon'])
  assert.deepEqual([toggleDay([1, 2], 2), toggleDay([1], 3)], [[1], [1, 3]])
})

function clockwork(t, { docs = {}, run = () => {}, known = ['w'] } = {}) {
  const clock = { now: at('2026-12-24T06:00:00Z') }
  const ran = []
  const jobs = { workflow: {
    has: (id) => known.includes(id),
    check(id) {
      if (!known.includes(id)) throw new ChatError('not-found', 'gone')
    },
    run(one) {
      ran.push([one.id, one.input])
      run(one)
    },
  } }
  const store = { readDoc: (name) => structuredClone(docs[name]), writeDoc: (name, data) => { docs[name] = structuredClone(data) } }
  const open = () => {
    const scheduler = createScheduler({ store, jobs, now: () => clock.now, tick: 1e9 })
    t.after(scheduler.close)
    return scheduler
  }
  return { clock, ran, docs, store, open, scheduler: open() }
}
const mine = { kind: 'workflow', id: 'w', on: true, ...daily, input: ' Space ' }

test('a saved schedule starts its job once each time, and one that is off never does', (t) => {
  const { scheduler, clock, ran, docs } = clockwork(t)
  let changes = 0
  scheduler.onChange = () => changes++
  scheduler.save(mine)
  scheduler.check()
  assert.deepEqual([ran.length, iso(scheduler.list[0].next), changes], [0, '2026-12-24T07:00:00.000Z', 1])
  clock.now = at('2026-12-24T07:00:01Z')
  scheduler.check()
  scheduler.check()
  assert.deepEqual(ran, [['w', 'Space']])
  assert.deepEqual([iso(docs.schedules[0].next), docs.schedules[0].last.state], ['2026-12-25T07:00:00.000Z', 'started'])
  scheduler.save({ ...mine, on: false })
  assert.equal(scheduler.list[0].next, null)
  clock.now = at('2026-12-26T12:00:00Z')
  scheduler.check()
  assert.equal(ran.length, 1)
  scheduler.remove({ kind: 'workflow', id: 'w' })
  assert.deepEqual(docs.schedules, [])
})

test('after a break a job starts once when it is a little late, and is skipped when it is very late', (t) => {
  const { scheduler, clock, ran, open } = clockwork(t)
  scheduler.save({ ...mine, every: 'hour' })
  scheduler.close()
  clock.now = at('2026-12-24T07:00:00Z') + LATE
  const second = open()
  second.check()
  second.check()
  assert.equal(ran.length, 1)
  second.close()
  clock.now += LATE + 2 * 60 * 60_000
  const third = open()
  third.check()
  assert.deepEqual([ran.length, third.list[0].last.state], [1, 'missed'])
  assert.ok(third.list[0].next > clock.now)
})

test('a job that cannot start says why and is tried again at its next time', (t) => {
  let problem = new ChatError('conflict', 'This workflow is already running.')
  const { scheduler, clock, ran } = clockwork(t, { run: () => { if (problem) throw problem } })
  scheduler.save(mine)
  clock.now = at('2026-12-24T07:00:00Z')
  scheduler.check()
  assert.deepEqual([scheduler.list[0].last.state, scheduler.list[0].last.error], ['failed', 'This workflow is already running.'])
  problem = undefined
  clock.now = at('2026-12-25T07:00:00Z')
  scheduler.check()
  assert.deepEqual([ran.length, scheduler.list[0].last.state, scheduler.list[0].last.error], [2, 'started', undefined])
})

test('nothing starts when its next time cannot be saved, so it cannot start twice', (t) => {
  t.mock.method(console, 'error', () => {})
  const { scheduler, clock, ran, store } = clockwork(t)
  scheduler.save(mine)
  const { writeDoc } = store
  store.writeDoc = () => { throw new Error('the disk is full') }
  clock.now = at('2026-12-24T07:00:00Z')
  scheduler.check()
  assert.equal(ran.length, 0)
  store.writeDoc = writeDoc
  scheduler.check()
  assert.equal(ran.length, 1)
})

test('only known jobs can be planned, and what is gone disappears', (t) => {
  const { scheduler, docs, open } = clockwork(t, { docs: { schedules: [{ ...mine, id: 'old', next: 0 }, { ...mine, kind: 'chat', next: 0 }] } })
  assert.deepEqual(scheduler.list, [])
  assert.throws(() => scheduler.save({ ...mine, kind: 'chat' }), /Invalid data/)
  assert.throws(() => scheduler.save({ ...mine, kind: 'toString' }), /Invalid data/)
  assert.throws(() => scheduler.save({ ...mine, id: 'other' }), /gone/)
  assert.throws(() => scheduler.save({ ...mine, on: 'yes' }), /Invalid data/)
  assert.throws(() => scheduler.save({ ...mine, days: [] }), /at least one day/)
  assert.equal(docs.schedules.length, 2)
  open()
})

test('the zone of the user is kept, and a wrong one is ignored', (t) => {
  const { scheduler, open, docs } = clockwork(t)
  assert.ok(scheduler.zone)
  scheduler.locate('Asia/Tokyo')
  scheduler.locate('Mars/Base')
  scheduler.locate(undefined)
  assert.deepEqual([scheduler.zone, open().zone, docs.zone], ['Asia/Tokyo', 'Asia/Tokyo', 'Asia/Tokyo'])
})

test('the clock works by itself', async (t) => {
  const ran = []
  const docs = {}
  let now = at('2026-12-24T06:59:59.900Z')
  const began = performance.now()
  const scheduler = createScheduler({
    store: { readDoc: (name) => docs[name], writeDoc: (name, data) => { docs[name] = data } },
    jobs: { workflow: { has: () => true, check: () => {}, run: ({ id }) => ran.push(id) } },
    now: () => now + (performance.now() - began),
  })
  t.after(scheduler.close)
  scheduler.save(mine)
  for (let left = 200; ran.length === 0 && left > 0; left--) await new Promise((resolve) => setTimeout(resolve, 10))
  assert.deepEqual(ran, ['w'])
})

test('the schedule says where its results go, and names no former agent', () => {
  const chats = [{ id: 'm', main: true, title: 'x' }, { id: 's', title: 'Stocks' }]
  assert.match(placeOf(undefined, chats), /on the board/)
  assert.match(placeOf({ chat: 's' }, chats), /thread "Stocks"/)
  for (const chat of ['m', 'deleted']) assert.match(placeOf({ chat }, chats), /main chat/)
  assert.deepEqual(['user', 'byte', 'meldbot', 'editor', undefined].map(managed), ['Managed by you', 'Managed by Meld Bot', 'Managed by Meld Bot', '', ''])
})
