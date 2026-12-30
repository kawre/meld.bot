// The agents' files on disk: a folder for each agent, with everything in it encrypted.
// Agents' programs may run as the same system user and read any file, so permissions alone would not keep them out.
// The key is in the vault. Names are inside a sealed list; on disk there are only random ones, so a name cannot lead anywhere.
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto'
import { closeSync, fsyncSync, lstatSync, mkdirSync, openSync, readdirSync, readFileSync, renameSync, rmSync, writeSync } from 'node:fs'
import path from 'node:path'
import { MEMORY_FILE } from '../core/files.js'
import { ChatError } from '../core/ports.js'

const DOC = 'files'
const LIST = 'list'
const NONCE = 12
const TAG = 16
const AGENT = /^[a-z][a-z0-9]{0,30}(-[a-z0-9]{1,30})?$/
const RESERVED = /^(con|prn|aux|nul|com\d|lpt\d)$/
const BLOB = /^[0-9a-f]{32}$/

/** The memory was called memory.md before. A file the user added under that name is theirs, and an existing new memory is never replaced. The new name is saved with the next change. */
function renameMemory(list) {
  if (list.some(({ name }) => name.toLowerCase() === MEMORY_FILE)) return list
  return list.map((one) => (one.by === 'agent' && one.name.toLowerCase() === 'memory.md' ? { ...one, name: MEMORY_FILE } : one))
}

/**
 * @param {object} options
 * @param {string} options.folder the data folder
 * @param {import('../core/ports.js').Store} options.store
 * @param {import('../core/ports.js').Vault} [options.vault] missing where the key would lie open next to the files
 * @returns {import('../core/ports.js').Shelf}
 */
export function openShelf({ folder, store, vault }) {
  const root = path.join(folder, 'files')
  const lists = new Map()
  let key

  /** An existing key is never replaced, because the files would be lost with it. */
  function unlock() {
    if (key) return key
    const saved = store.readDoc(DOC)
    if (saved) return (key = Buffer.from(vault.open(saved.key), 'base64'))
    const fresh = randomBytes(32)
    store.writeDoc(DOC, { kind: vault.kind, key: vault.seal(fresh.toString('base64')) })
    return (key = fresh)
  }
  function state() {
    if (key) return 'on'
    if (!vault) return 'off'
    const saved = store.readDoc(DOC)
    if (saved && saved.kind !== vault.kind) return 'sealed'
    try {
      unlock()
      return 'on'
    } catch {
      return saved ? 'sealed' : 'off'
    }
  }
  function check() {
    if (state() !== 'on') throw new ChatError('missing', "Meld Bot's files cannot be opened on this server now.")
  }

  /** `place` ties the contents to one agent and one file, so a copy put in another agent's folder does not open. */
  function seal(place, data) {
    const nonce = randomBytes(NONCE)
    const cipher = createCipheriv('aes-256-gcm', key, nonce).setAAD(Buffer.from(place))
    const body = Buffer.concat([cipher.update(data), cipher.final()])
    return Buffer.concat([nonce, cipher.getAuthTag(), body])
  }
  function open(place, sealed) {
    try {
      const decipher = createDecipheriv('aes-256-gcm', key, sealed.subarray(0, NONCE), { authTagLength: TAG })
      decipher.setAAD(Buffer.from(place)).setAuthTag(sealed.subarray(NONCE, NONCE + TAG))
      return Buffer.concat([decipher.update(sealed.subarray(NONCE + TAG)), decipher.final()])
    } catch {
      throw new ChatError('invalid', 'This file is damaged and cannot be opened.')
    }
  }

  function homeOf(agent) {
    if (!AGENT.test(agent) || RESERVED.test(agent)) throw new ChatError('invalid', 'Invalid data.')
    return path.join(root, agent)
  }
  /** A link in place of a folder could lead outside. */
  function prepare(home) {
    for (const one of [root, home]) {
      mkdirSync(one, { recursive: true, mode: 0o700 })
      if (!lstatSync(one).isDirectory()) throw new Error(`Not a folder: ${one}`)
    }
  }
  const namesIn = (home) => {
    try {
      return readdirSync(home)
    } catch (error) {
      if (error.code === 'ENOENT') return []
      throw error
    }
  }
  /** Either the whole new file is there after a crash or the old one. */
  function writeWhole(file, data) {
    const tmp = `${file}.tmp`
    const handle = openSync(tmp, 'w', 0o600)
    try {
      try {
        for (let at = 0; at < data.length;) at += writeSync(handle, data, at)
        fsyncSync(handle)
      } finally {
        closeSync(handle)
      }
      renameSync(tmp, file)
    } catch (error) {
      rmSync(tmp, { force: true })
      throw error
    }
  }

  /** The agent's list. `blob` is the name on disk and does not leave this file. */
  function entries(agent) {
    check()
    const known = lists.get(agent)
    if (known) return known
    const home = homeOf(agent)
    const names = namesIn(home)
    let list = []
    if (names.includes(LIST)) {
      prepare(home)
      list = renameMemory(JSON.parse(open(`${agent}/${LIST}`, readFileSync(path.join(home, LIST))).toString()))
      // What an interrupted save left behind. Without a list we would not know what is needed, so then nothing is deleted.
      const needed = new Set([LIST, ...list.map(({ blob }) => blob)])
      for (const name of names) if (!needed.has(name) && BLOB.test(name.replace(/\.tmp$/, ''))) rmSync(path.join(home, name), { force: true })
    }
    lists.set(agent, list)
    return list
  }
  /** Saving the list is the moment a change takes effect. */
  function commit(agent, next, gone) {
    const home = homeOf(agent)
    writeWhole(path.join(home, LIST), seal(`${agent}/${LIST}`, Buffer.from(JSON.stringify(next))))
    lists.set(agent, next)
    for (const { blob } of gone) {
      try {
        rmSync(path.join(home, blob), { force: true })
      } catch {
        // E.g. an antivirus is reading it. It goes with the next start.
      }
    }
  }
  const show = ({ blob: _, ...entry }) => entry

  return {
    state,
    list: (agent) => entries(agent).map(show),
    read(agent, id) {
      const entry = entries(agent).find((one) => one.id === id)
      if (!entry) throw new ChatError('not-found', 'This file no longer exists.')
      let sealed
      try {
        sealed = readFileSync(path.join(homeOf(agent), entry.blob))
      } catch (error) {
        if (error.code === 'ENOENT') throw new ChatError('not-found', 'This file no longer exists.')
        throw error
      }
      return open(`${agent}/${entry.blob}`, sealed)
    },
    put(agent, entry, data) {
      const list = entries(agent)
      const home = homeOf(agent)
      const blob = randomBytes(16).toString('hex')
      prepare(home)
      writeWhole(path.join(home, blob), seal(`${agent}/${blob}`, data))
      const old = list.find(({ id }) => id === entry.id)
      const next = { ...entry, blob }
      commit(agent, old ? list.map((one) => (one === old ? next : one)) : [...list, next], old ? [old] : [])
    },
    remove(agent, ids) {
      const list = entries(agent)
      const gone = list.filter(({ id }) => ids.includes(id))
      if (gone.length > 0) commit(agent, list.filter((one) => !gone.includes(one)), gone)
    },
    holds: (agent) => namesIn(homeOf(agent)).some((name) => BLOB.test(name)),
  }
}
