import { MAX_PDF } from '../../core/papers.js'
import { t } from '../i18n/index.ts'
import type { Attachment } from '../types.ts'
import { ApiError, command, type Connection } from './api.ts'

// PDFs in the message field, the same on the computer and on the phone. The server reads the file and keeps it.

/** Sending a large file from a phone and reading it can take a while. */
const PATIENCE = 180_000

export const isPdf = ({ type, name }: { type: string; name: string }) => type === 'application/pdf' || (!type && /\.pdf$/i.test(name))

/** What the message field shows while the PDF is being read. */
export const unread = (name: string): Attachment => ({ name, kind: 'pdf', data: '', pending: true })
export const isUnread = ({ pending }: Attachment) => pending === true

/** A PDF that waits in the message field for its password. The password goes to `unlock` and is kept nowhere. */
export type Locked = Attachment & { unlock(password: string): void; problem?: string }
export const isLocked = (file: Attachment): file is Locked => 'unlock' in file

/** @param encode the file in base64; called only when its size is right */
export async function readPdf({ name, size }: { name: string; size: number }, encode: () => Promise<string>, to?: Connection, password?: string): Promise<Attachment> {
  if (size > MAX_PDF) throw new Error(t('This PDF is too large (limit 25 MB).'))
  try {
    const { id, pages, missed } = await command<{ id: string; pages: number; missed?: string }>('read-pdf', { data: await encode(), ...(password && { password }) }, to, PATIENCE)
    return { name, kind: 'pdf', data: id, pages, ...(missed && { missed }) }
  } catch (error) {
    // A server from before PDFs does not know this address.
    if (error instanceof ApiError && error.code === 'not-found') throw new Error(t('This server cannot read PDFs yet. Update Meldbot on it.'))
    throw error
  }
}

type Field = {
  /** Changes the files in the message field. */
  edit(change: (files: Attachment[]) => Attachment[]): void
  /** The file does not stay in the field. */
  onRefuse(error: Error): void
  onWarn(name: string, warning: string): void
}

export type Picked = { name: string; read: () => Promise<Attachment> } | { pdf: { name: string; size: number }; encode: () => Promise<string> }

export async function addAttachments(picked: Picked[], field: Field, to?: Connection) {
  if (!picked.length) return
  const cards = picked.map((item): Attachment => 'pdf' in item ? unread(item.pdf.name) : { name: item.name, kind: 'text', data: '', pending: true })
  field.edit((files) => [...files, ...cards])
  for (const [index, item] of picked.entries()) {
    const card = cards[index]
    if ('pdf' in item) {
      await addPdf(item.pdf, item.encode, card, field, to)
      continue
    }
    try {
      const ready = await item.read()
      field.edit((files) => files.map((file) => file === card ? ready : file))
    } catch (error) {
      field.edit((files) => files.filter((file) => file !== card))
      field.onRefuse(error as Error)
    }
  }
}

/** After these the same file can still open, so its card stays and asks again. */
const AGAIN = ['wrong-password', 'limit', 'network']

/** Has the server read the PDF shown as `card`, and updates the card. A locked one asks for its password in place. */
export async function addPdf(file: { name: string; size: number }, encode: () => Promise<string>, card: Attachment, { edit, onRefuse, onWarn }: Field, to?: Connection) {
  let shown = card
  function put(now?: Attachment) {
    const old = shown
    if (now) shown = now
    edit((files) => files.flatMap((one) => (one !== old ? [one] : now ? [now] : [])))
  }
  async function read(password?: string) {
    try {
      const ready = await readPdf(file, encode, to, password)
      put(ready)
      const warning = warnPdf(ready)
      if (warning) onWarn(file.name, warning)
    } catch (error) {
      const { message } = error as Error
      const code = error instanceof ApiError ? error.code : ''
      const again = password !== undefined && AGAIN.includes(code)
      if (code !== 'locked' && !again) {
        put()
        return onRefuse(new Error(`${file.name}: ${message}`))
      }
      put({
        ...unread(file.name),
        ...(again && { problem: message }),
        unlock(password: string) {
          put(unread(file.name))
          void read(password)
        },
      } as Locked)
    }
  }
  await read()
}

/** Pages and what is missing, in one short line. */
export function aboutPdf({ pages = 1, missed }: Attachment) {
  const count = pages === 1 ? t('1 page') : t('{count} pages', { count: pages })
  return missed ? t('{count}, without {pages}', { count, pages: missed }) : count
}

/** For the user, when agents will not see all of it. */
export const warnPdf = ({ name, missed }: Attachment) =>
  missed ? t('Meld Bot will not see all of "{name}": it is too long, or a part could not be read. Missing pages: {pages}.', { name, pages: missed }) : undefined
