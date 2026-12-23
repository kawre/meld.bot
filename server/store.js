// The shared server's database: one SQLite file, open in only one program at a time.
import { chmodSync, mkdirSync } from 'node:fs'
import path from 'node:path'
import { DatabaseSync } from 'node:sqlite'

const VERSION = 1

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
      CREATE TABLE IF NOT EXISTS docs (name TEXT PRIMARY KEY, data TEXT NOT NULL) STRICT;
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
  const get = db.prepare('SELECT data FROM docs WHERE name = ?')
  const set = db.prepare('INSERT OR REPLACE INTO docs (name, data) VALUES (?, ?)')
  const store = {
    readChats: () => all.all().map(({ data, ...row }) => ({ ...row, chat: data && JSON.parse(data) })),
    writeChat: ({ id, rev, removed, chat }) => void put.run(id, rev, removed, chat && JSON.stringify(chat)),
    readDoc(name) {
      const row = get.get(name)
      return row && JSON.parse(row.data)
    },
    writeDoc: (name, data) => void set.run(name, JSON.stringify(data)),
    close: () => db.isOpen && db.close(),
  }
  if (!store.readDoc('id')) store.writeDoc('id', crypto.randomUUID())
  return { id: store.readDoc('id'), ...store }
}
