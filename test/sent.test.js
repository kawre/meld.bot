import assert from 'node:assert/strict'
import { afterEach, test } from 'node:test'
import { setLanguage } from '../src/i18n/index.ts'
import { dayName, hourOf, momentOf, openedDay } from '../src/lib/sent.ts'

const at = (year, month, day, hour = 12, minute = 0) => new Date(year, month - 1, day, hour, minute).getTime()
const now = at(2026, 12, 30, 0, 10)

afterEach(() => setLanguage('en'))

test('only the first message of a day opens it', () => {
  const days = (...times) => times.map((time) => ({ at: time })).map((_, index, rows) => openedDay(rows, index))
  const late = at(2026, 12, 29, 23, 59)
  assert.deepEqual(days(late, now), [late, now])
  assert.deepEqual(days(at(2026, 12, 30, 1), at(2026, 12, 30, 23)), [at(2026, 12, 30, 1), undefined])
  assert.deepEqual(days(undefined, now), [undefined, now])
  assert.deepEqual(days(late, undefined, late, undefined, now), [late, undefined, undefined, undefined, now])
})

test('a day is named after the calendar, in the language of the app', () => {
  assert.equal(dayName(now, now), 'Today')
  setLanguage('pl')
  assert.equal(dayName(now, now), 'Dzisiaj')
  assert.equal(dayName(at(2026, 12, 29, 23, 59), now), 'Wczoraj')
  assert.equal(dayName(at(2026, 12, 28), now), 'Poniedzia\u0142ek, 28 grudnia')
  assert.equal(dayName(at(2025, 12, 28), now), '28 grudnia 2025')
})

test('days stay right when the clocks change', () => {
  setLanguage('pl')
  assert.equal(dayName(at(2026, 3, 28, 0, 30), at(2026, 3, 29, 23)), 'Wczoraj')
  assert.equal(dayName(at(2026, 10, 24, 23, 30), at(2026, 10, 25, 23, 30)), 'Wczoraj')
})

test('the time of one message has its date and the year only when it is another one', () => {
  setLanguage('pl')
  assert.equal(hourOf(at(2026, 12, 29, 9, 5)), '09:05')
  assert.equal(momentOf(at(2026, 12, 29, 18, 53), now), '29 grudnia, 18:53')
  assert.equal(momentOf(at(2025, 12, 29, 18, 53), now), '29 grudnia 2025, 18:53')
})
