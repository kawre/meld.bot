// Gives the Meldbot server one file from this computer, for a picture an agent shows in the chat or a locked file it opens.
import { createReadStream } from 'node:fs'
import { stat } from 'node:fs/promises'

const MAX_FILE = 25_000_000

/** The agent may read everything here anyway, so the path needs no checking. Only a regular file, because a pipe or a device might never end. */
export async function sendFile(path, res) {
  const info = await stat(String(path)).catch(() => null)
  if (!info?.isFile()) return void res.writeHead(404).end()
  if (info.size > MAX_FILE) return void res.writeHead(413).end()
  createReadStream(path)
    .on('error', () => (res.headersSent ? res.destroy() : res.writeHead(404).end()))
    .once('open', () => res.writeHead(200, { 'content-type': 'application/octet-stream', 'x-content-type-options': 'nosniff' }))
    .pipe(res)
}
