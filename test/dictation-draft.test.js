import assert from 'node:assert/strict'
import { test } from 'node:test'
import { addSpoken, dropSpoken } from '../src/lib/wav.ts'

test('words of a cancelled dictation leave the draft, and the rest of it stays', () => {
  assert.equal(dropSpoken(addSpoken('typed', 'spoken words'), 'spoken words'), 'typed')
  assert.equal(dropSpoken(addSpoken('typed\n', 'spoken'), 'spoken'), 'typed\n')
  assert.equal(dropSpoken('spoken', 'spoken'), '')
  assert.equal(dropSpoken('spoken and edited', 'spoken'), 'spoken and edited')
  assert.equal(dropSpoken('typed ', ''), 'typed ')
})
