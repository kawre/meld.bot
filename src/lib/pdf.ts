import { MAX_PDF } from '../../core/papers.js'
import { t } from '../i18n/index.ts'
import type { Attachment } from '../types.ts'
import { ApiError, command, type Connection } from './api.ts'

// PDFs in the message field, the same on the computer and on the phone. The server reads the file and keeps it.

/** Sending a large file from a phone and reading it can take a while. */
const PATIENCE = 180_000

export const isPdf = ({ type, name }: { type: string; name: string }) => type === 'application/pdf' || (!type && /\.pdf$/i.test(name))

/** What the message field shows while the PDF is being read. */
export const unread = (name: string): Attachment => ({ name, kind: 'pdf', data: '' })
export const isUnread = ({ kind, data }: Attachment) => kind === 'pdf' && data === ''

/** @param encode the file in base64; called only when its size is right */
export async function readPdf({ name, size }: { name: string; size: number }, encode: () => Promise<string>, to?: Connection): Promise<Attachment> {
  if (size > MAX_PDF) throw new Error(t('The file "{name}" is too large (limit 25 MB)', { name }))
  try {
    const { id, pages, missed } = await command<{ id: string; pages: number; missed?: string }>('read-pdf', { data: await encode() }, to, PATIENCE)
    return { name, kind: 'pdf', data: id, pages, ...(missed && { missed }) }
  } catch (error) {
    // A server from before PDFs does not know this address.
    const old = error instanceof ApiError && error.code === 'not-found'
    throw new Error(`${name}: ${old ? t('This server cannot read PDFs yet. Update Meldbot on it.') : (error as Error).message}`)
  }
}

/** Pages and what is missing, in one short line. */
export function aboutPdf({ pages = 1, missed }: Attachment) {
  const count = pages === 1 ? t('1 page') : t('{count} pages', { count: pages })
  return missed ? t('{count}, without {pages}', { count, pages: missed }) : count
}

/** For the user, when agents will not see all of it. */
export const warnPdf = ({ name, missed }: Attachment) =>
  missed ? t('Agents will not see all of "{name}": it is too long, or a part could not be read. Missing pages: {pages}.', { name, pages: missed }) : undefined
