import { randomBytes } from 'node:crypto'
import { closeSync, copyFileSync, existsSync, fsyncSync, lstatSync, mkdirSync, openSync, readdirSync, readFileSync, renameSync, rmSync, writeSync } from 'node:fs'
import path from 'node:path'

export const DEFAULT_MAX_BYTES = 5 * 1024 * 1024 * 1024
const DOC = 'stored-images'
const ID = /^[0-9a-f]{32}$/

export function parseMaxBytes(raw, fallback = DEFAULT_MAX_BYTES) {
  if (raw === undefined || raw === null || raw === '') return fallback
  const value = Number(raw)
  return Number.isSafeInteger(value) && value > 0 ? value : fallback
}

function prepare(dir) {
  mkdirSync(dir, { recursive: true, mode: 0o700 })
  if (!lstatSync(dir).isDirectory()) throw Object.assign(new Error(`Not a folder: ${dir}`), { code: 'ENOTDIR' })
}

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

function moveFile(from, to) {
  try {
    renameSync(from, to)
  } catch (error) {
    if (error?.code !== 'EXDEV') throw error
    copyFileSync(from, to)
    rmSync(from, { force: true })
  }
}

function namesIn(dir) {
  try {
    return readdirSync(dir)
  } catch (error) {
    if (error.code === 'ENOENT') return []
    throw error
  }
}

export function openMedia({ folder, store, maxBytes = DEFAULT_MAX_BYTES, now = Date.now }) {
  const imagesDir = path.join(folder, 'images')
  const stagingDir = path.join(folder, 'staging')
  const limit = parseMaxBytes(maxBytes)

  let entries = []
  let totalBytes = 0
  let undo

  function save() {
    store?.writeDoc(DOC, entries)
  }

  function removeFile(dir, id) {
    try {
      rmSync(path.join(dir, id), { force: true })
    } catch {
    }
  }

  function evict() {
    let changed = false
    while (totalBytes > limit && entries.length > 0) {
      const oldest = entries.shift()
      totalBytes -= oldest.size
      removeFile(imagesDir, oldest.id)
      changed = true
    }
    return changed
  }

  function load() {
    const saved = Array.isArray(store?.readDoc(DOC)) ? store.readDoc(DOC) : []
    const kept = []
    const seen = new Set()
    let dirty = false
    for (const item of saved) {
      if (!item || !ID.test(item.id) || seen.has(item.id) || !existsSync(path.join(imagesDir, item.id))) {
        dirty = true
        continue
      }
      seen.add(item.id)
      kept.push(item)
      totalBytes += item.size
    }
    entries = kept
    for (const name of namesIn(imagesDir)) {
      if (!seen.has(name)) removeFile(imagesDir, name)
    }
    if (evict()) dirty = true
    if (dirty) save()
  }

  function together(work) {
    if (undo) return work()
    const before = { entries, totalBytes }
    const steps = []
    entries = [...entries]
    undo = steps
    let result
    try {
      result = work()
    } catch (error) {
      entries = before.entries
      totalBytes = before.totalBytes
      for (const step of [...steps.reverse(), save]) {
        try {
          step()
        } catch (problem) {
          console.error(problem)
        }
      }
      throw error
    } finally {
      undo = undefined
    }
    try {
      if (evict()) save()
    } catch (error) {
      console.error(error)
    }
    return result
  }

  load()

  return {
    together,
    maxBytes: limit,
    stats: () => ({ count: entries.length, bytes: totalBytes, maxBytes: limit }),
    has: (id) => ID.test(id) && entries.some((entry) => entry.id === id),
    stage(data) {
      prepare(stagingDir)
      const id = randomBytes(16).toString('hex')
      writeWhole(path.join(stagingDir, id), data)
      return { id }
    },
    readStaged(id) {
      if (!ID.test(id)) return null
      try {
        return readFileSync(path.join(stagingDir, id))
      } catch {
        return null
      }
    },
    dropStaged(ids) {
      for (const id of ids) {
        if (ID.test(id)) removeFile(stagingDir, id)
      }
    },
    sweepStaged(usedIds) {
      for (const name of namesIn(stagingDir)) {
        if (!usedIds.has(name)) removeFile(stagingDir, name)
      }
    },
    commitStaged(items, { chat, at = now() } = {}) {
      prepare(imagesDir)
      for (const item of items) {
        if (!ID.test(item.id) || !existsSync(path.join(stagingDir, item.id))) {
          throw new Error('A staged picture is missing. Stage the batch again.')
        }
      }
      return together(() => {
        for (const item of items) {
          const [from, to] = [path.join(stagingDir, item.id), path.join(imagesDir, item.id)]
          moveFile(from, to)
          undo.push(() => moveFile(to, from))
          entries.push({ id: item.id, type: item.type, width: item.width, height: item.height, size: item.size, at, chat })
          totalBytes += item.size
        }
        save()
        return items.map((item) => item.id)
      })
    },
    put({ data, type, width, height, chat, at = now() }) {
      prepare(imagesDir)
      return together(() => {
        const id = randomBytes(16).toString('hex')
        writeWhole(path.join(imagesDir, id), data)
        undo.push(() => removeFile(imagesDir, id))
        entries.push({ id, type, width, height, size: data.length, at, chat })
        totalBytes += data.length
        save()
        return { id }
      })
    },
    read(id) {
      if (!ID.test(id)) return null
      const entry = entries.find((one) => one.id === id)
      if (!entry) return null
      try {
        const data = readFileSync(path.join(imagesDir, id))
        return { ...entry, data }
      } catch {
        return null
      }
    },
    sweep(used, dropped, chats = new Set()) {
      const next = []
      let changed = false
      for (const entry of entries) {
        if (!used.has(entry.id) && (dropped.has(entry.id) || chats.has(entry.chat))) {
          totalBytes -= entry.size
          removeFile(imagesDir, entry.id)
          changed = true
        } else {
          next.push(entry)
        }
      }
      if (changed) {
        entries = next
        save()
      }
    },
  }
}

export const imagesIn = (messages) => messages.flatMap(({ files }) => files ?? []).filter(({ image }) => typeof image === 'string' && ID.test(image)).map(({ image }) => image)
