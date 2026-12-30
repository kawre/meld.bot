// The look of a thread: its icon, colour and place, chosen by the user or for them.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { COLORS, colorFor, dressed, iconFor, ICONS, MAX_GOAL, readLook } from '../core/marks.js'
import { drawings } from '../src/design/drawings.ts'
import { nameOfIcon, templates } from '../src/lib/marks.ts'

test('the name and the purpose of a thread choose its icon, in English and in Polish', () => {
  const wanted = {
    'Stock market': 'chart', 'Analiza giełdy': 'chart', 'Trip to Rome': 'travel', 'Podróż do Rzymu': 'travel', 'Remont łazienki': 'tools', 'Trening': 'sport',
    'Garden': 'garden', 'Ogród': 'garden', 'Hello there': 'chat', '': 'chat',
  }
  for (const [title, icon] of Object.entries(wanted)) assert.equal(iconFor(title), icon, title)
  assert.equal(iconFor('Monday', 'Plan my training'), iconFor('Plan my training'), 'the purpose helps when the name says nothing')
  assert.equal(iconFor('Trip', 'Plan my training'), 'travel', 'the name comes first')
  assert.equal(iconFor(undefined, undefined), 'chat')
})

test('every icon can be drawn and has a name, and every template uses a known one', () => {
  for (const icon of ICONS) assert.ok(drawings[icon], icon)
  assert.equal(new Set(ICONS.map(nameOfIcon)).size, ICONS.length)
  for (const { icon, color } of templates) assert.ok(ICONS.includes(icon) && color in COLORS)
})

test('a new thread gets the colour the fewest others have and the last place, and keeps what was chosen', () => {
  const tones = Object.keys(COLORS)
  assert.equal(colorFor([]), tones[0])
  assert.equal(colorFor([{ color: tones[0] }]), tones[1])
  assert.equal(colorFor(tones.map((color) => ({ color }))), tones[0])
  assert.equal(colorFor([{ color: tones[0], archived: true }]), tones[0], 'an archived thread does not hold its colour')
  assert.equal(colorFor([{ color: tones[0] }], 'red'), 'red')
  assert.equal(colorFor([{ color: 'red' }], 'red'), tones[0], 'a taken colour gives way to a free one')
  assert.equal(colorFor(tones.map((color) => ({ color })), 'red'), 'red', 'with all taken equally, the wanted one is fine')
  const bare = { id: 'a', title: 'Trip', messages: [] }
  assert.deepEqual(dressed(bare, [{ color: tones[0], place: 4 }, {}]), { ...bare, icon: 'travel', color: tones[1], place: 5 })
  const own = { ...bare, icon: 'pet', color: 'red', place: 0 }
  assert.equal(dressed(own, []), own)
  assert.equal(dressed({ ...bare, title: 'Hm', messages: [{ role: 'user', by: 'news', text: 'garden' }, { role: 'user', text: 'My training' }] }, []).icon, 'sport')
})

test('a look takes only what is known, and an empty purpose removes it', () => {
  assert.deepEqual(readLook({ icon: 'pet', color: 'red', goal: ' Walks ', more: 1 }), { icon: 'pet', color: 'red', goal: 'Walks' })
  assert.deepEqual(readLook({}), {})
  assert.deepEqual(readLook(undefined), {})
  assert.deepEqual(readLook({ goal: ' ' }), { goal: undefined })
  for (const wrong of [{ icon: 'nope' }, { color: '#fff' }, { color: 'constructor' }, { goal: 1 }, { goal: 'x'.repeat(MAX_GOAL + 1) }]) assert.throws(() => readLook(wrong), { code: 'invalid' })
})
