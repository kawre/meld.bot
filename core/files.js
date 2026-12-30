// The files of the agent, which it and the user can read. Whose files a call is about comes from the server, never from the agent,
// so there is no name to forge.
import { ChatError } from './ports.js'

export const LIMITS = { name: 100, file: 3 * 1024 * 1024, all: 200 * 1024 * 1024, count: 400 }
/** Where Meldbot keeps the agent's memory. Files with a dot at the start are for the agent and for Meldbot: the user's list leaves them out. */
export const MEMORY_FILE = '.memory.md'
/** One reading fits in what the programs pass on to the model. */
const PART = 30_000

const TOOLS = [
  {
    name: 'list_files',
    rare: true,
    description: 'Lists your own files with their kind, size, date and whether they came from the user. They stay between chats, and only you and the user can read them. Files attached to a message are not here.',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'read_file',
    rare: true,
    description: `Returns one of your own files: a text, or an image that you then see. A text longer than ${PART} characters comes in parts; the end of each says how to get the next one.`,
    inputSchema: {
      type: 'object',
      properties: { name: { type: 'string', description: 'The name of the file, from list_files.' }, start: { type: 'integer', description: 'The character to start from, as the previous part says. Default 0.' } },
      required: ['name'],
    },
  },
  {
    name: 'write_file',
    rare: true,
    description: 'Saves a text as one of your own files, where the user can open it too. Use it for results worth coming back to, not for a short answer. Without `append` or `find` it creates the file or replaces all of it, so to change a part use one of these.',
    inputSchema: {
      type: 'object',
      properties: {
        name: { type: 'string', description: 'A plain name with an extension, e.g. trip-plan.md. There are no folders. A dot at the start hides the file from the user, so use it only for your own notes.' },
        text: { type: 'string', description: 'The whole contents, or with `append` or `find` only the new piece.' },
        append: { type: 'boolean', description: 'true adds the text at the end, without a new line of its own.' },
        find: { type: 'string', description: 'The passage to put `text` in place of, copied exactly. It must occur in the file once. Not together with `append`.' },
      },
      required: ['name', 'text'],
    },
  },
  {
    name: 'delete_file',
    rare: true,
    description: 'Deletes one of your own files for good; it cannot be brought back. Use it when the user wants the file gone, or for something you saved yourself and no longer need. Never delete a file from the user on your own idea.',
    inputSchema: { type: 'object', properties: { name: { type: 'string', description: 'The name of the file, from list_files.' } }, required: ['name'] },
  },
]

/** Only what never changes: new instructions would restart the sessions programs keep. */
export const GUIDE =
  'You have your own files, which stay between chats (list_files). Keep results worth coming back to there, and look there when the user refers to earlier work. Every chat and workflow sees the same files. .memory.md holds your memory of the user: Meldbot keeps it up to date by itself and shows it to you, so change it only when the user asks you to remember or forget something. The user does not see files with a dot at the start of the name, so never keep results for them there.'

const invalid = (message) => new ChatError('invalid', message)
/** Tells the agent why a tool did nothing. The user does not see it, so it is not translated. */
const refuse = (text) => new Error(text)

/** Names are not paths here, but the user downloads files under them, so they must be safe on every system. */
const RESERVED = /^(con|prn|aux|nul|conin\$|conout\$|(com|lpt)[0-9\u00b9\u00b2\u00b3])\s*(\.|$)/i
// Besides separators: control, invisible and direction-changing characters, which can disguise a name.
const FORBIDDEN = /[\\/:*?"<>|\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}]/u
export function readName(raw) {
  const name = typeof raw === 'string' ? raw.normalize('NFC') : ''
  if (!name || name.length > LIMITS.name || FORBIDDEN.test(name) || /^(\s|\.[.\s])|[.\s]$/.test(name) || RESERVED.test(name)) {
    throw invalid('This file name is not allowed. Use a plain name, without folders.')
  }
  return name
}
/** A name from the user's device, made to fit. Without a dot at the start, because the file would vanish from the user's list. */
function fitName(raw) {
  const name = String(raw ?? '').normalize('NFC').replace(new RegExp(FORBIDDEN, 'gu'), '-').replace(/^[.\s]+|[.\s]+$/g, '')
  const dot = name.lastIndexOf('.')
  const end = dot > 0 ? name.slice(dot).slice(0, 12) : ''
  return readName(name.slice(0, dot > 0 ? Math.min(dot, LIMITS.name - 8 - end.length) : LIMITS.name - 8).trimEnd() + end)
}
/** Names that differ only in case are one file, as on most computers. */
const same = (a, b) => a.toLowerCase() === b.toLowerCase()
export const isMemory = (name) => typeof name === 'string' && same(name.normalize('NFC'), MEMORY_FILE)
const isShown = ({ name }) => !name.startsWith('.')

const starts = (data, ...bytes) => bytes.every((byte, at) => byte === null || data[at] === byte)
function imageType(data) {
  if (starts(data, 0x89, 0x50, 0x4e, 0x47)) return 'image/png'
  if (starts(data, 0xff, 0xd8, 0xff)) return 'image/jpeg'
  if (starts(data, 0x47, 0x49, 0x46, 0x38)) return 'image/gif'
  return starts(data, 0x52, 0x49, 0x46, 0x46, null, null, null, null, 0x57, 0x45, 0x42, 0x50) ? 'image/webp' : null
}
/** What a file is comes from its contents, because a name can say anything. */
function kindOf(data) {
  const type = imageType(data)
  if (type) return { kind: 'image', type }
  try {
    const text = new TextDecoder('utf-8', { fatal: true }).decode(data)
    // A small PDF can pass for a text, but its insides say nothing to anyone.
    if (!text.includes('\0') && !text.startsWith('%PDF-')) return { kind: 'text', type: 'text/plain' }
  } catch {
    // Not a text.
  }
  throw invalid('Only images and text files can be kept here.')
}

/**
 * @typedef {import('./ports.js').FileEntry} FileEntry
 * @param {object} options
 * @param {import('./ports.js').Shelf} options.shelf
 * @param {() => string[]} options.agents ids of all agents
 */
export function createFiles({ shelf, agents, newId = () => crypto.randomUUID(), now = Date.now }) {
  let onChange = () => {}
  let onMemory = () => {}

  /** A removed agent may still be finishing a reply; it must leave nothing behind. */
  function own(agent) {
    if (!agents().includes(agent)) throw new ChatError('not-found', 'There is no such agent.')
    return shelf.list(agent)
  }
  /** Everything the agent has, also what the user does not see. Undefined when files cannot be opened here, null when the list is damaged. */
  function all(agent) {
    if (shelf.state() !== 'on') return undefined
    try {
      return shelf.list(agent)
    } catch (error) {
      console.error(error)
      return null
    }
  }
  function find(agent, id) {
    const file = own(agent).find((one) => one.id === id)
    if (!file) throw new ChatError('not-found', 'This file no longer exists.')
    return file
  }
  function put(agent, name, data, by) {
    const files = own(agent)
    const old = files.find((file) => same(file.name, name))
    if (data.length > LIMITS.file) throw invalid('This file is too large (limit 3 MB).')
    if (!old && files.length >= LIMITS.count) throw new ChatError('limit', 'There are already 400 files. Delete some first.')
    const total = files.reduce((sum, file) => sum + (file === old ? 0 : file.size), data.length)
    if (total > LIMITS.all) throw new ChatError('limit', 'The files would take more than 200 MB. Delete some first.')
    const file = { id: old?.id ?? newId(), name: old?.name ?? name, size: data.length, ...kindOf(data), at: now(), by }
    shelf.put(agent, file, data)
    onChange(agent)
    return file
  }
  function remove(agent, files) {
    shelf.remove(agent, files.map(({ id }) => id))
    onChange(agent)
  }

  const named = (agent, raw) => {
    const name = readName(raw)
    const file = own(agent).find((one) => same(one.name, name))
    if (!file) throw refuse('You have no such file. See list_files.')
    return file
  }
  const textOf = (agent, file) => {
    if (file.kind !== 'text') throw refuse('This file is not a text.')
    return new TextDecoder().decode(shelf.read(agent, file.id))
  }

  const calls = {
    list_files(agent) {
      const files = own(agent)
      const about = ({ name, kind, size, at, by }) => `- ${name} (${kind}, ${size} bytes, ${new Date(at).toISOString().slice(0, 16)}${by === 'user' ? ', from the user' : ''})`
      return { text: files.length > 0 ? files.map(about).join('\n') : 'You have no files yet.' }
    },
    read_file(agent, { name, start = 0 }) {
      const file = named(agent, name)
      if (file.kind === 'image') return { file, image: { type: file.type, data: shelf.read(agent, file.id) } }
      const text = textOf(agent, file)
      const from = Number.isSafeInteger(start) && start > 0 ? start : 0
      if (from > 0 && from >= text.length) throw refuse(`The file has only ${text.length} characters.`)
      // Not in the middle of a character made of two units.
      const part = text.slice(from, from + PART).replace(/[\ud800-\udbff]$/, '')
      const end = from + part.length
      return { file, text: end < text.length ? `${part}\n[Characters ${from}-${end} of ${text.length}. For more, use start: ${end}.]` : part || 'The file is empty.' }
    },
    write_file(agent, { name, text, append, find }) {
      if (typeof text !== 'string') throw refuse('The text is missing.')
      let whole = text
      if (append === true || find !== undefined) {
        const before = append === true && !own(agent).some((file) => same(file.name, readName(name))) ? '' : textOf(agent, named(agent, name))
        if (append === true) whole = before + text
        else {
          const parts = typeof find === 'string' && find ? before.split(find) : []
          if (parts.length !== 2) throw refuse('The passage must occur in the file exactly once.')
          whole = parts.join(text)
        }
      }
      const file = put(agent, readName(name), new TextEncoder().encode(whole), 'agent')
      return { file, text: `Saved ${file.name}, ${file.size} bytes.` }
    },
    delete_file(agent, { name }) {
      const file = named(agent, name)
      remove(agent, [file])
      return { file, text: 'Deleted.' }
    },
  }

  return {
    /** @returns {'on' | 'off' | 'sealed'} `off` when nothing here would protect them, `sealed` when their key cannot be opened */
    state: () => shelf.state(),
    /** @param {(agent: string) => void} listener */
    set onChange(listener) {
      onChange = listener
    },
    set onMemory(listener) {
      onMemory = listener
    },
    /** Lists for the user's devices: of the given agents, or of everyone. Null when a list is damaged. */
    lists(only) {
      if (shelf.state() !== 'on') return {}
      return Object.fromEntries(agents().filter((agent) => !only || only.has(agent)).map((agent) => [agent, all(agent)?.filter(isShown) ?? null]))
    },
    all,
    /** The whole text of a file, or undefined when there is no such text. */
    text(agent, name) {
      const file = all(agent)?.find((one) => same(one.name, name))
      return file?.kind === 'text' ? new TextDecoder().decode(shelf.read(agent, file.id)) : undefined
    },
    /** Whether the user would lose files with this agent. Works without the key too, so that it is never removed together with files nobody has looked at. */
    holds: (agent) => all(agent)?.some(isShown) ?? shelf.holds(agent),
    /** Clears what a removed agent left. */
    forget(agent) {
      if (shelf.holds(agent)) shelf.remove(agent, shelf.list(agent).map(({ id }) => id))
    },

    // For the user.
    open(agent, id) {
      const file = find(agent, id)
      return { file, data: shelf.read(agent, id) }
    },
    /** A file with a name already taken gets a number, so that an upload replaces nothing. */
    add(agent, raw, data) {
      const name = fitName(raw)
      const files = own(agent)
      const [, stem, end] = /^(.+?)(\.[^.]*)?$/.exec(name)
      let free = name
      for (let number = 2; files.some((file) => same(file.name, free)); number++) free = `${stem} (${number})${end ?? ''}`
      return put(agent, free, data, 'user')
    },
    remove: (agent, id) => remove(agent, [find(agent, id)]),
    clear: (agent) => remove(agent, own(agent).filter(isShown)),

    // For the agent.
    tools: TOOLS,
    /** @returns {{text?: string, image?: {type: string, data: Uint8Array}, file?: FileEntry}} */
    call(agent, tool, input, chat) {
      const learns = chat && tool === 'write_file' && isMemory(input?.name)
      const before = learns ? this.text(agent, MEMORY_FILE) : undefined
      const done = calls[tool](agent, Object(input))
      if (learns) onMemory({ chat, before })
      return done
    },
  }
}
