import { createCipheriv, createHmac, pbkdf2 as derive, timingSafeEqual } from 'node:crypto'
import { promisify } from 'node:util'
import { crc32, inflateRaw as inflate } from 'node:zlib'
import { ChatError } from '../core/ports.js'

const pbkdf2 = promisify(derive)
const inflateRaw = promisify(inflate)

const ENTRY = 0x02014b50
const LOCAL = 0x04034b50
const END = 0x06054b50
const LARGE = 0xffffffff
const STORED = 0
const DEFLATED = 8
const AES = 99
const MAX_ENTRIES = 2000

const refuse = (text) => new Error(text)
const damaged = () => refuse('This ZIP file is damaged.')
const wrong = () => new ChatError('wrong-password', 'Wrong password. Try again.')

function readList(data) {
  let end = data.length - 22
  while (end >= Math.max(0, data.length - 65_557) && data.readUInt32LE(end) !== END) end--
  if (end < 0 || data.readUInt32LE(end) !== END) throw damaged()
  const count = data.readUInt16LE(end + 10)
  let at = data.readUInt32LE(end + 16)
  if (count === 0xffff || at === LARGE || count > MAX_ENTRIES) throw refuse('This ZIP file is too large.')
  return Array.from({ length: count }, () => {
    if (data.readUInt32LE(at) !== ENTRY) throw damaged()
    const [nameSize, extraSize, noteSize] = [28, 30, 32].map((place) => data.readUInt16LE(at + place))
    const extra = at + 46 + nameSize
    const entry = {
      name: data.toString('utf8', at + 46, extra), flags: data.readUInt16LE(at + 8), method: data.readUInt16LE(at + 10), time: data.readUInt16LE(at + 12),
      crc: data.readUInt32LE(at + 16), packed: data.readUInt32LE(at + 20), size: data.readUInt32LE(at + 24), at: data.readUInt32LE(at + 42), extra: data.subarray(extra, extra + extraSize),
    }
    at = extra + extraSize + noteSize
    return entry
  }).filter(({ name }) => !name.endsWith('/'))
}

function list(data) {
  try {
    return readList(data)
  } catch (error) {
    throw error instanceof RangeError ? damaged() : error
  }
}

function contentsOf(data, { at, packed }) {
  if (at + 30 > data.length || data.readUInt32LE(at) !== LOCAL) throw damaged()
  const from = at + 30 + data.readUInt16LE(at + 26) + data.readUInt16LE(at + 28)
  if (from + packed > data.length) throw damaged()
  return data.subarray(from, from + packed)
}

function aesOf({ extra }) {
  for (let at = 0; at + 4 <= extra.length; at += 4 + extra.readUInt16LE(at + 2)) {
    if (extra.readUInt16LE(at) !== 0x9901 || at + 11 > extra.length) continue
    const strength = extra[at + 8]
    if (strength >= 1 && strength <= 3) return { size: 8 + strength * 8, method: extra.readUInt16LE(at + 9) }
  }
  throw damaged()
}

async function openAes(data, { size }, password) {
  const salt = size / 2
  if (data.length < salt + 12) throw damaged()
  const keys = await pbkdf2(password, data.subarray(0, salt), 1000, size * 2 + 2, 'sha1')
  if (!timingSafeEqual(keys.subarray(size * 2), data.subarray(salt, salt + 2))) throw wrong()
  const body = data.subarray(salt + 2, -10)
  const seal = createHmac('sha1', keys.subarray(size, size * 2)).update(body).digest().subarray(0, 10)
  if (!timingSafeEqual(seal, data.subarray(-10))) throw wrong()
  const counters = Buffer.alloc(Math.ceil(body.length / 16) * 16)
  for (let at = 0; at < counters.length; at += 16) counters.writeUInt32LE(at / 16 + 1, at)
  const pad = createCipheriv(`aes-${size * 8}-ecb`, keys.subarray(0, size), null).setAutoPadding(false).update(counters)
  return Buffer.from(body.map((byte, at) => byte ^ pad[at]))
}

const TABLE = Uint32Array.from({ length: 256 }, (_, index) => {
  let value = index
  for (let bit = 0; bit < 8; bit++) value = value & 1 ? (value >>> 1) ^ 0xedb88320 : value >>> 1
  return value
})
const step = (crc, byte) => (crc >>> 8) ^ TABLE[(crc ^ byte) & 0xff]

function openOld(data, { flags, time, crc }, password) {
  if (data.length < 12) throw damaged()
  let [a, b, c] = [0x12345678, 0x23456789, 0x34567890]
  const mix = (byte) => {
    a = step(a, byte)
    b = (Math.imul(b + (a & 0xff), 134_775_813) + 1) | 0
    c = step(c, b >>> 24)
  }
  for (const byte of Buffer.from(password)) mix(byte)
  const plain = Buffer.from(data.map((byte) => {
    const word = c | 2
    const value = byte ^ ((Math.imul(word, word ^ 1) >>> 8) & 0xff)
    mix(value)
    return value
  }))
  if (plain[11] !== (flags & 8 ? time >>> 8 : crc >>> 24)) throw wrong()
  return plain.subarray(12)
}

async function open(data, entry, password, limit) {
  if (entry.flags & 0x2040) throw refuse('This kind of encryption is not supported.')
  if (entry.packed === LARGE || entry.size > limit) throw refuse('The file inside is too large (limit 25 MB).')
  const raw = contentsOf(data, entry)
  const aes = entry.method === AES && aesOf(entry)
  const method = aes ? aes.method : entry.method
  if (![STORED, DEFLATED].includes(method)) throw refuse('The file inside is packed in a way that cannot be opened here.')
  const plain = !(entry.flags & 1) ? raw : aes ? await openAes(raw, aes, password) : openOld(raw, entry, password)
  const broken = () => (entry.flags & 1 && !aes ? wrong() : damaged())
  const whole = method === STORED ? plain : await inflateRaw(plain, { maxOutputLength: limit }).catch(() => {
    throw broken()
  })
  if (whole.length !== entry.size || (!aes && crc32(whole) !== entry.crc)) throw broken()
  return whole
}

export const createUnzip = ({ limit }) => ({
  list: (data) => list(data).map((entry) => ({ name: entry.name, size: entry.size, locked: Boolean(entry.flags & 1), open: (password = '') => open(data, entry, password, limit) })),
})
