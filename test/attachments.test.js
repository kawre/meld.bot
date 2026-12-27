import assert from 'node:assert/strict'
import { test } from 'node:test'
import { addAttachments, isUnread } from '../src/lib/pdf.ts'

function draft() {
  const field = {
    files: [],
    errors: [],
    edit(change) { field.files = change(field.files) },
    onRefuse(error) { field.errors.push(error.message) },
  }
  return field
}

test('the entire selection blocks sending until the last read finishes or fails', async () => {
  const field = draft()
  const image = Promise.withResolvers()
  const text = Promise.withResolvers()
  const loading = addAttachments([
    { name: 'photo.jpg', read: () => image.promise },
    { name: 'empty.txt', read: () => text.promise },
    { name: 'bad.txt', read: async () => { throw new Error('unreadable') } },
  ], field)
  assert.deepEqual(field.files.map(isUnread), [true, true, true])
  image.resolve({ name: 'photo.jpg', kind: 'image', data: 'photo' })
  await image.promise
  assert.deepEqual(field.files.map(isUnread), [false, true, true])
  text.resolve({ name: 'empty.txt', kind: 'text', data: '' })
  await loading
  assert.deepEqual(field.errors, ['unreadable'])
  assert.deepEqual(field.files.map(file => file.kind), ['image', 'text'])
  assert.equal(field.files.some(isUnread), false)
})

test('removed attachments cannot return in a new draft with the same filename', async () => {
  const field = draft()
  const old = Promise.withResolvers()
  const loading = addAttachments([{ name: 'a.txt', read: () => old.promise }], field)
  field.files = []
  const next = { name: 'a.txt', kind: 'text', data: 'new' }
  await addAttachments([{ name: next.name, read: async () => next }], field)
  old.resolve({ ...next, data: 'old' })
  await loading
  assert.deepEqual(field.files, [next])
})

test('a PDF in a mixed selection reserves its position and fails independently', async () => {
  const field = draft()
  const file = { name: 'notes.txt', kind: 'text', data: 'notes' }
  const loading = addAttachments([
    { name: file.name, read: async () => file },
    { pdf: { name: 'bad.pdf', size: 10 }, encode: async () => { throw new Error('failed') } },
  ], field)
  assert.deepEqual(field.files.map(card => card.name), ['notes.txt', 'bad.pdf'])
  assert.ok(field.files.every(isUnread))
  await loading
  assert.deepEqual(field.files, [file])
  assert.deepEqual(field.errors, ['bad.pdf: failed'])
})
