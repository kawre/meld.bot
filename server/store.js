// The shared server's database: one SQLite file, open in only one program at a time.
import { chmodSync, mkdirSync } from 'node:fs'
import path from 'node:path'
import { DatabaseSync } from 'node:sqlite'

const VERSION = 2

const SPLIT = `
  INSERT INTO messages (chat, at, data) SELECT chats.id, one.key, one.value FROM chats, json_each(chats.data, '$.messages') AS one WHERE chats.data IS NOT NULL;
  UPDATE chats SET data = json_remove(data, '$.messages') WHERE data IS NOT NULL;`

/** Another Meldbot already has the database open. */
export class StoreBusy extends Error {}

/** @returns {import('../core/ports.js').Store} */
export function openStore(folder) {
  mkdirSync(folder, { recursive: true, mode: 0o700 })
  const file = path.join(folder, 'meldbot.db')
  const db = new DatabaseSync(file, { timeout: 0 })
  try {
    // The lock stays until the program closes; the system releases it even after a crash.
    db.exec('PRAGMA locking_mode = EXCLUSIVE; PRAGMA journal_mode = WAL; BEGIN IMMEDIATE')
    const { user_version: version } = db.prepare('PRAGMA user_version').get()
    if (version > VERSION) throw new Error('The database comes from a newer version of Meldbot. Update the app.')
    db.exec(`
      CREATE TABLE IF NOT EXISTS chats (id TEXT PRIMARY KEY, rev INTEGER NOT NULL, removed INTEGER, data TEXT) STRICT;
      CREATE TABLE IF NOT EXISTS messages (chat TEXT NOT NULL, at INTEGER NOT NULL, data TEXT NOT NULL, PRIMARY KEY (chat, at)) STRICT;
      CREATE TABLE IF NOT EXISTS recaps (chat TEXT PRIMARY KEY, upto TEXT NOT NULL, text TEXT NOT NULL) STRICT;
      CREATE TABLE IF NOT EXISTS briefs (chat TEXT PRIMARY KEY, upto TEXT NOT NULL, gist TEXT NOT NULL, text TEXT NOT NULL) STRICT;
      CREATE TABLE IF NOT EXISTS docs (name TEXT PRIMARY KEY, data TEXT NOT NULL) STRICT;
      CREATE TABLE IF NOT EXISTS papers (id TEXT PRIMARY KEY, at INTEGER NOT NULL, card TEXT NOT NULL, reading TEXT NOT NULL, data BLOB NOT NULL) STRICT;
      ${version === 1 ? SPLIT : ''}
      PRAGMA user_version = ${VERSION};
      COMMIT`)
  } catch (error) {
    db.close()
    // SQLITE_BUSY
    throw error.errcode === 5 ? new StoreBusy('The database is already open in another Meldbot window or server.') : error
  }
  chmodSync(file, 0o600)

  const all = db.prepare('SELECT id, rev, removed, data FROM chats')
  const put = db.prepare('INSERT OR REPLACE INTO chats (id, rev, removed, data) VALUES (?, ?, ?, ?)')
  const allMessages = db.prepare('SELECT chat, data FROM messages ORDER BY chat, at')
  const putMessage = db.prepare('INSERT OR REPLACE INTO messages (chat, at, data) VALUES (?, ?, ?)')
  const cutMessages = db.prepare('DELETE FROM messages WHERE chat = ? AND at >= ?')
  const getRecap = db.prepare('SELECT upto, text FROM recaps WHERE chat = ?')
  const putRecap = db.prepare('INSERT OR REPLACE INTO recaps (chat, upto, text) VALUES (?, ?, ?)')
  const dropRecap = db.prepare('DELETE FROM recaps WHERE chat = ?')
  const getBrief = db.prepare('SELECT upto, gist, text FROM briefs WHERE chat = ?')
  const putBrief = db.prepare('INSERT OR REPLACE INTO briefs (chat, upto, gist, text) VALUES (?, ?, ?, ?)')
  const dropBrief = db.prepare('DELETE FROM briefs WHERE chat = ?')
  const get = db.prepare('SELECT data FROM docs WHERE name = ?')
  const set = db.prepare('INSERT OR REPLACE INTO docs (name, data) VALUES (?, ?)')
  const dropDoc = db.prepare('DELETE FROM docs WHERE name = ?')
  const addPaper = db.prepare('INSERT INTO papers (id, at, card, reading, data) VALUES (?, ?, ?, ?, ?)')
  // Each part is read alone, because the file can be large.
  const readPart = (name) => {
    const one = db.prepare(`SELECT ${name} AS value FROM papers WHERE id = ?`)
    return (id) => one.get(id)?.value
  }
  const [readCard, readReading, readPaper] = ['card', 'reading', 'data'].map(readPart)
  const parsed = (text) => text && JSON.parse(text)
  const listPapers = db.prepare('SELECT id, at FROM papers')
  const removePaper = db.prepare('DELETE FROM papers WHERE id = ?')
  const written = new Map()
  function readChats() {
    const said = new Map()
    for (const { chat, data } of allMessages.iterate()) {
      if (!said.has(chat)) said.set(chat, [])
      said.get(chat).push(JSON.parse(data))
    }
    return all.all().map(({ data, ...row }) => {
      const messages = said.get(row.id) ?? []
      written.set(row.id, messages)
      return { ...row, chat: data && { ...JSON.parse(data), messages } }
    })
  }
  function writeChat({ id, rev, removed, chat }) {
    const { messages = [], ...head } = chat ?? {}
    const before = written.get(id) ?? []
    db.exec('BEGIN')
    try {
      put.run(id, rev, removed, chat && JSON.stringify(head))
      messages.forEach((message, at) => message !== before[at] && putMessage.run(id, at, JSON.stringify(message)))
      if (!written.has(id) || messages.length < before.length) cutMessages.run(id, messages.length)
      db.exec('COMMIT')
    } catch (error) {
      if (db.isTransaction) db.exec('ROLLBACK')
      throw error
    }
    written.set(id, messages)
  }
  const store = {
    readChats,
    writeChat,
    readRecap: (chat) => getRecap.get(chat),
    writeRecap: (chat, recap) => void (recap ? putRecap.run(chat, recap.upto, recap.text) : dropRecap.run(chat)),
    readBrief: (chat) => getBrief.get(chat),
    writeBrief: (chat, brief) => void (brief ? putBrief.run(chat, brief.upto, brief.gist, brief.text) : dropBrief.run(chat)),
    readDoc(name) {
      const row = get.get(name)
      return row && JSON.parse(row.data)
    },
    writeDoc: (name, data) => void set.run(name, JSON.stringify(data)),
    deleteDoc: (name) => void dropDoc.run(name),
    addPaper: ({ id, at, card, reading, data }) => void addPaper.run(id, at, JSON.stringify(card), JSON.stringify(reading), data),
    readCard: (id) => parsed(readCard(id)),
    readReading: (id) => parsed(readReading(id)),
    readPaper,
    listPapers: () => listPapers.all(),
    removePaper: (id) => void removePaper.run(id),
    close: () => db.isOpen && db.close(),
  }
  if (!store.readDoc('id')) store.writeDoc('id', crypto.randomUUID())
  return { id: store.readDoc('id'), ...store }
}
