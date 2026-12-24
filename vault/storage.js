// The vault's files. Everything in them is encrypted; the key comes from outside and never lies next to them.
import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from 'node:crypto'
import { closeSync, existsSync, fsyncSync, mkdirSync, openSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import path from 'node:path'

const NONCE = 12
const TAG = 16

/** AES-256-GCM. The name of the file is sealed in, so that one cannot stand in for another. */
export function createSeal(secret) {
  const key = Buffer.from(hkdfSync('sha256', secret, '', 'meldbot vault', 32))
  return {
    seal(text, name) {
      const nonce = randomBytes(NONCE)
      const cipher = createCipheriv('aes-256-gcm', key, nonce).setAAD(Buffer.from(name))
      const body = Buffer.concat([cipher.update(text, 'utf8'), cipher.final()])
      return Buffer.concat([nonce, cipher.getAuthTag(), body]).toString('base64')
    },
    open(sealed, name) {
      const data = Buffer.from(sealed, 'base64')
      const decipher = createDecipheriv('aes-256-gcm', key, data.subarray(0, NONCE), { authTagLength: TAG })
      decipher.setAAD(Buffer.from(name)).setAuthTag(data.subarray(NONCE, NONCE + TAG))
      return Buffer.concat([decipher.update(data.subarray(NONCE + TAG)), decipher.final()]).toString('utf8')
    },
  }
}

/** @param {{folder: string, seal(text: string, name: string): string, open(sealed: string, name: string): string}} options */
export function openStorage({ folder, seal, open }) {
  const fileOf = (name) => path.join(folder, name)
  return {
    read: (name) => (existsSync(fileOf(name)) ? open(readFileSync(fileOf(name), 'utf8'), name) : undefined),
    /** After a crash there is either the whole new file or the old one. */
    write(name, text) {
      const sealed = seal(text, name)
      mkdirSync(folder, { recursive: true, mode: 0o700 })
      const handle = openSync(`${fileOf(name)}.new`, 'w', 0o600)
      try {
        writeFileSync(handle, sealed)
        fsyncSync(handle)
      } finally {
        closeSync(handle)
      }
      renameSync(`${fileOf(name)}.new`, fileOf(name))
    },
  }
}
