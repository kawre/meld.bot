// Pictures agents show in the chat. The server fetches each one once and keeps it with the message,
// so the user's devices never load anything from an address an agent chose.
import { ChatError } from './ports.js'

const MB = 1024 * 1024
/** A chat travels whole to every new device, so its pictures must stay light. `count` and `all` are for one reply. */
export const LIMITS = { file: 4 * MB, all: 8 * MB, count: 4, side: 16_384, pixels: 40_000_000 }
/** Including those that did not load, so that a loop of guessed addresses ends. */
const MAX_TRIES = 12
const MAX_ADDRESS = 2000
const MAX_CAPTION = 200

const MAX_DESCRIPTION = 1000
const BATCH = /^[\w-]{1,64}$/
const IMAGE_ID = /^[0-9a-f]{32}$/

const invalid = (text) => new ChatError('invalid', text)
/** Tells the agent why a tool did nothing. The user does not see it, so it is not translated. */
const refuse = (text) => new Error(text)

/** A full address of a public site. Only its form is checked, because even looking up a name can carry text out. */
export function readSite(address, max) {
  const url = typeof address === 'string' && address.length <= max ? URL.parse(address) : null
  const named = url && /^[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z][a-z0-9-]*$/.test(url.hostname)
  if (!named || url.protocol !== 'https:' || url.port || url.username || url.password) return null
  url.hash = ''
  return url
}
export function readAddress(address) {
  const url = readSite(address, MAX_ADDRESS)
  if (!url) throw invalid('A picture needs the full https:// address of a public site.')
  return url
}

const text = (data, at, length) => String.fromCharCode(...data.subarray(at, at + length))

/** How a camera was held, from the Exif part of a JPEG; from 5 up the picture lies on its side. */
function turnOf(view, at) {
  const start = at + 6
  const little = view.getUint16(start) === 0x4949
  const list = start + view.getUint32(start + 4, little)
  for (let left = view.getUint16(list, little), entry = list + 2; left > 0; left--, entry += 12) {
    if (view.getUint16(entry, little) === 0x0112) return view.getUint16(entry + 8, little)
  }
  return 1
}

function sizeOfJpeg(data, view) {
  let turned = false
  for (let at = 2; ;) {
    if (view.getUint8(at) !== 0xff) return null
    const mark = view.getUint8(at + 1)
    if (mark === 0xff) {
      at++
      continue
    }
    if (mark >= 0xc0 && mark <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(mark)) {
      const [height, width] = [view.getUint16(at + 5), view.getUint16(at + 7)]
      return turned ? [height, width] : [width, height]
    }
    if (mark === 0xe1 && text(data, at + 4, 6) === 'Exif\0\0') {
      try {
        turned = turnOf(view, at + 4) >= 5
      } catch {
        // Damaged details do not spoil the picture.
      }
    }
    at += 2 + view.getUint16(at + 2)
  }
}

function sizeOfWebp(data, view) {
  const three = (at) => view.getUint16(at, true) + (view.getUint8(at + 2) << 16)
  const kind = text(data, 12, 4)
  if (kind === 'VP8X') return [three(24) + 1, three(27) + 1]
  if (kind === 'VP8 ' && three(23) === 0x2a019d) return [view.getUint16(26, true) & 0x3fff, view.getUint16(28, true) & 0x3fff]
  if (kind !== 'VP8L' || view.getUint8(20) !== 0x2f) return null
  const bits = view.getUint32(21, true)
  return [(bits & 0x3fff) + 1, ((bits >>> 14) & 0x3fff) + 1]
}

function measure(data) {
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength)
  if (text(data, 0, 8) === '\x89PNG\r\n\x1a\n' && text(data, 12, 4) === 'IHDR') return ['image/png', [view.getUint32(16), view.getUint32(20)]]
  if (/^GIF8[79]a$/.test(text(data, 0, 6))) return ['image/gif', [view.getUint16(6, true), view.getUint16(8, true)]]
  if (text(data, 0, 4) === 'RIFF' && text(data, 8, 4) === 'WEBP') return ['image/webp', sizeOfWebp(data, view)]
  if (text(data, 0, 3) === '\xff\xd8\xff') return ['image/jpeg', sizeOfJpeg(data, view)]
  return []
}

export function inspectPicture(data) {
  if (data.length > LIMITS.file) throw tooLarge()
  let type
  let size
  try {
    [type, size] = measure(data)
  } catch {
  }
  if (!size?.every((side) => side > 0)) throw invalid('This is not a PNG, JPEG, GIF or WebP picture.')
  const [width, height] = size
  if (Math.max(width, height) > LIMITS.side || width * height > LIMITS.pixels) throw tooLarge()
  return { type, width, height }
}

/**
 * Turns the bytes of a picture into what a message holds. What it is comes from the bytes, because a name or a header can say anything.
 * No SVG: it is a page that can hold scripts and addresses.
 * @param {Uint8Array} data
 * @returns {import('../src/types.ts').Attachment}
 */
export function toAttachment(data, name) {
  const { type, width, height } = inspectPicture(data)
  return { name, kind: 'image', data: `data:${type};base64,${Buffer.from(data.buffer, data.byteOffset, data.byteLength).toString('base64')}`, width, height }
}
export const tooLarge = () => invalid('This picture is too large (limit 4 MB and 40 megapixels).')

/** What the model gets back of the pictures agents showed: only their captions. It would pay for each again in every message. */
export const forModel = (files, role) =>
  role === 'assistant' ? files?.map(({ name }) => ({ name, kind: 'shown', data: '' })) : files

/** Only known fields of a picture from a device's copy of a chat. */
export function readSavedPicture({ width, height, url, state, image }) {
  const side = (value) => Number.isSafeInteger(value) && value > 0
  const known = typeof url === 'string' && URL.parse(url)?.protocol === 'https:'
  const stored = typeof image === 'string' && IMAGE_ID.test(image)
  return {
    ...(side(width) && side(height) && { width, height }),
    ...(stored && { image }),
    ...(state === 'removed' && { state }),
    ...(known && { url, state: state === 'waiting' ? state : 'failed' }),
  }
}

/** Loads a picture that has only an address so far. */
export async function loadPicture(pictures, { name, url }, signal) {
  return toAttachment(await pictures.load(readAddress(url), signal), name)
}

const describe = ({ free, shelves }) => ({
  name: 'show_image',
  rare: true,
  description: [
    'Shows the user a picture in the chat, as a part of your reply. Use it when seeing really helps more than words, e.g. what a place, a plant, a product or a chart looks like; never as decoration.',
    `It is the only way: the app does not load pictures from Markdown. One reply can have at most ${LIMITS.count}.`,
    'One call shows one picture. To show several as one group, call it for each with the same `batch` and `stage`, then once more with that `batch`, `commit` and a caption for them all.',
    'A picture you generate yourself appears in the chat on its own, so do not show it again and do not write where it is saved.',
    !free && 'The user sees the name of the site and loads the picture with a tap.',
  ].filter(Boolean).join(' '),
  inputSchema: {
    type: 'object',
    properties: {
      address: { type: 'string', description: 'The https address of the image file itself (PNG, JPEG, GIF or WebP, at most 4 MB; about 1200 pixels wide is enough). Use one you have seen in your sources and never guess it. A web page with the picture on it does not work.' },
      ...(shelves.length > 0 && { file: { type: 'string', description: `Instead of an address, a picture you have: ${shelves.map(({ about }) => about).join(', or ')}.` } }),
      caption: { type: 'string', description: 'What the picture shows, in a few words in the language of the user. It is read out to those who cannot see it.' },
      batch: { type: 'string', description: 'A name for pictures shown together: letters, digits, - and _.' },
      order: { type: 'integer', description: 'With `stage`: the place among them, from 0. Default: the order of the calls.' },
      stage: { type: 'boolean', description: 'true puts this picture aside in the batch. The user sees nothing until `commit`.' },
      commit: { type: 'boolean', description: 'true shows all pictures of the batch, with this caption when the user opens them. Give no picture with it when all are staged: one given here is added.' },
    },
    required: ['caption'],
  },
})

/**
 * The pictures of one reply.
 * @param {import('./ports.js').Pictures} pictures
 * @param {(part: import('./ports.js').Shown) => void} show
 */
export function createAlbum(pictures, show) {
  let tries = 0
  let count = 0
  let size = 0
  /** One that did not load. The next one takes its place, so that the user does not see the agent's failed attempts. */
  let failed
  let seq = 0
  const staged = new Map()

  function place(picture, was = failed) {
    if (was === failed) failed = undefined
    show({ picture, ...(was && { was }) })
    return picture
  }
  function weigh(data) {
    if (size + data.length > LIMITS.all) throw invalid('The pictures in this reply are too large together.')
    size += data.length
  }
  /** Runs `work` with a place taken, and gives it back when there is no picture. */
  async function take(work) {
    if (count >= LIMITS.count) throw refuse(`At most ${LIMITS.count} pictures in one reply.`)
    count++
    try {
      return await work()
    } catch (error) {
      count--
      throw error
    }
  }

  async function resolveShelf(agent, file, name, stop) {
    for (const shelf of pictures.shelves) {
      const data = await shelf.open(agent, file, stop)
      if (!data) continue
      const picture = toAttachment(data, name)
      weigh(data)
      return picture
    }
    throw refuse('You have no such picture.')
  }
  async function open(agent, file, name, stop) {
    place(await resolveShelf(agent, file, name, stop))
  }
  async function load(url, name, stop) {
    const loading = place({ name, kind: 'image', data: '', url: url.href, state: 'loading' })
    try {
      const data = await pictures.load(url, stop)
      const picture = toAttachment(data, name)
      weigh(data)
      place(picture, loading)
    } catch (error) {
      failed = place({ ...loading, state: 'failed' }, loading)
      throw error
    }
  }
  async function resolveStaged(agent, { address, file }, name, stop) {
    if (typeof file === 'string' && file && pictures.shelves.length > 0) {
      return await take(() => resolveShelf(agent, file, name, stop))
    }
    const url = readAddress(address)
    if (pictures.free) {
      return await take(async () => {
        const data = await pictures.load(url, stop)
        const picture = toAttachment(data, name)
        weigh(data)
        return picture
      })
    }
    return await take(async () => ({ name, kind: 'image', data: '', url: url.href, state: 'waiting' }))
  }
  function enter(group, position, work) {
    const list = staged.get(group) ?? []
    staged.set(group, list)
    const entry = { order: position, seq: ++seq, state: 'coming' }
    list.push(entry)
    entry.ready = work().then((picture) => {
      Object.assign(entry, { picture, state: 'here' })
      return list.filter(({ state }) => state !== 'failed').indexOf(entry) + 1
    }, (error) => {
      entry.state = 'failed'
      throw error
    })
    return entry.ready
  }
  const readBatch = (raw) => {
    const value = raw === undefined || raw === '' ? 'default' : typeof raw === 'string' ? raw.trim() : ''
    if (!BATCH.test(value)) throw refuse('Invalid batch name.')
    return value
  }
  const readOrder = (raw) => {
    if (raw === undefined || raw === null || raw === '') return undefined
    if (typeof raw !== 'number' || !Number.isSafeInteger(raw) || raw < 0) throw refuse('Order must be a non-negative whole number.')
    return raw
  }

  return {
    tool: describe(pictures),
    /** @param {AbortSignal} stop */
    async show(agent, { address, file, caption, batch, order, stage, commit }, stop) {
      const name = typeof caption === 'string' ? caption.replace(/\s+/g, ' ').trim().slice(0, MAX_CAPTION) : ''
      const description = typeof caption === 'string' ? caption.replace(/\r\n/g, '\n').trim().slice(0, MAX_DESCRIPTION) : ''
      if (!name) throw refuse('The caption is missing.')
      if (++tries > MAX_TRIES) throw refuse('No more pictures in this reply. Finish without them.')
      if (stage || commit) {
        const group = readBatch(batch)
        const position = readOrder(order)
        const hasInput = (typeof file === 'string' && file && pictures.shelves.length > 0) || (typeof address === 'string' && address.trim() !== '')
        const own = stage || hasInput ? enter(group, position, () => resolveStaged(agent, { address, file }, name, stop)) : undefined
        if (!commit) return `Staged picture ${await own} in batch "${group}".`
        const list = staged.get(group) ?? []
        staged.delete(group)
        try {
          await own
        } catch (error) {
          staged.set(group, [...list, ...(staged.get(group) ?? [])])
          throw error
        }
        await Promise.allSettled(list.map(({ ready }) => ready))
        const files = list
          .filter(({ state }) => state === 'here')
          .sort((a, b) => (a.order ?? Infinity) - (b.order ?? Infinity) || a.seq - b.seq)
          .map(({ picture }) => picture)
        if (files.length === 0) throw refuse('No staged pictures in this batch.')
        show({ pictures: files, caption: description })
        return files.some(({ state }) => state === 'waiting')
          ? 'The user can load the pictures with a tap. You will not know whether they did, so the reply must make sense without them.'
          : 'Shown.'
      }
      if (typeof file === 'string' && file && pictures.shelves.length > 0) {
        await take(() => open(agent, file, name, stop))
        return 'Shown.'
      }
      const url = readAddress(address)
      if (pictures.free) {
        await take(() => load(url, name, stop))
        return 'Shown.'
      }
      await take(async () => place({ name, kind: 'image', data: '', url: url.href, state: 'waiting' }))
      return `The user can load it from ${url.hostname} with a tap. You will not know whether they did, so the reply must make sense without it.`
    },
    /** One that the agent's program made or sent by itself. */
    add({ name, data }) {
      if (count >= LIMITS.count) return
      try {
        const picture = toAttachment(data, name)
        weigh(data)
        count++
        place(picture)
      } catch (error) {
        console.error(`A picture from an agent was left out: ${error.message}`)
      }
    },
  }
}
