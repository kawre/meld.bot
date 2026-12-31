// Fetches the pictures agents show and the locked files they open: from public web addresses and from the agents' own computer.
import { readFile, stat } from 'node:fs/promises'
import { request as httpsRequest } from 'node:https'
import path from 'node:path'
import { MAX_LOCKED, readFileAddress } from '../core/locked.js'
import { LIMITS, readAddress, tooLarge } from '../core/pictures.js'
import { ChatError } from '../core/ports.js'

const PATIENCE = 15_000
const MAX_REDIRECTS = 3
const REDIRECTS = new Set([301, 302, 303, 307, 308])

const refuse = (text) => new ChatError('network', text)

const PICTURE = { noun: 'picture', limit: LIMITS.file, accept: 'image/png,image/jpeg,image/webp,image/gif', read: readAddress, tooLarge }
export const LOCKED_FILE = { noun: 'file', limit: MAX_LOCKED, accept: '*/*', read: readFileAddress, tooLarge: () => refuse('This file is too large (limit 25 MB).') }

/** Reads no more than it may have, whatever the sender says about its size. */
async function readAll(chunks, length, { limit, tooLarge }) {
  if (Number(length) > limit) throw tooLarge()
  const parts = []
  let size = 0
  for await (const chunk of chunks) {
    size += chunk.length
    if (size > limit) throw tooLarge()
    parts.push(chunk)
  }
  return Buffer.concat(parts)
}

/** Gives up together with `stop`, for work that cannot be interrupted, e.g. looking up a name. */
const until = (stop, work) => {
  const { promise, reject } = Promise.withResolvers()
  const leave = () => reject(stop.reason)
  if (stop.aborted) leave()
  stop.addEventListener('abort', leave, { once: true })
  return Promise.race([work, promise]).finally(() => stop.removeEventListener('abort', leave))
}

/**
 * @param {object} options
 * @param {(host: string, port: number) => Promise<string>} options.allow resolves a name once, refuses private addresses and returns the one to connect to
 * @param {typeof httpsRequest} [options.request]
 */
export function createDownload({ allow, request = httpsRequest, patience = PATIENCE }, want) {
  /** The connection goes to the address just checked, while the certificate must still belong to the name. */
  async function ask(url, stop) {
    const host = await until(stop, allow(url.hostname, 443))
    return new Promise((resolve, reject) => {
      request({
        host, servername: url.hostname, port: 443, path: url.pathname + url.search, agent: false, signal: stop,
        headers: { host: url.host, accept: want.accept, 'accept-encoding': 'identity', 'user-agent': 'Meldbot' },
      }, resolve).on('error', reject).end()
    })
  }

  return async function load(address, signal) {
    const late = AbortSignal.timeout(patience)
    const stop = signal ? AbortSignal.any([late, signal]) : late
    let url = address
    for (let left = MAX_REDIRECTS; ; left--) {
      let answer
      try {
        answer = await ask(url, stop)
        const { statusCode: status, headers } = answer
        if (REDIRECTS.has(status) && headers.location && left > 0) {
          url = want.read(URL.parse(headers.location, url)?.href)
          continue
        }
        if (status !== 200 || (headers['content-encoding'] ?? 'identity') !== 'identity') throw refuse(`${url.hostname} did not send the ${want.noun} (status ${status}).`)
        return await readAll(answer, headers['content-length'], want)
      } catch (error) {
        if (error instanceof ChatError) throw error
        // The same words for a private address and for none at all, so that nobody can look around our network with this.
        throw refuse(late.aborted ? `${url.hostname} did not send the ${want.noun} in time.` : `Could not connect to ${url.hostname}.`)
      } finally {
        answer?.destroy()
      }
    }
  }
}

/**
 * @param {object} options as for `createDownload`, and:
 * @param {boolean} [options.free] agents can open any address without asking anyway, so a picture gives them no new way to send text out
 * @param {import('../core/ports.js').PictureShelf[]} [options.shelves]
 * @returns {import('../core/ports.js').Pictures}
 */
export const createPictures = ({ free = false, shelves = [], ...options }) => ({ free, shelves, load: createDownload(options, PICTURE) })

/**
 * Pictures from the agents' separate computer, e.g. a chart or a screenshot saved there.
 * @param {string} address the tools of that computer
 * @returns {import('../core/ports.js').PictureShelf}
 */
export const createComputerShelf = (address, fetch = globalThis.fetch, want = PICTURE) => ({
  about: 'the full path of a file on your computer, e.g. /home/agent/chart.png',
  async open(_agent, file, signal) {
    if (!file.startsWith('/')) return null
    const url = new URL('/file', address)
    url.searchParams.set('path', file)
    // A redirect could lead the server to addresses the agents cannot reach themselves.
    const response = await fetch(url, { redirect: 'error', signal: AbortSignal.any([signal, AbortSignal.timeout(PATIENCE)]) })
      .catch(() => {
        throw refuse("Meld Bot's computer is not responding. Try again in a moment.")
      })
    if (!response.ok) {
      await response.body?.cancel()
      if (response.status === 413) throw want.tooLarge()
      return null
    }
    return readAll(response.body, response.headers.get('content-length'), want)
  },
})

export const createDisk = (want) => ({
  about: 'the full path of a file on this computer',
  async open(_agent, file) {
    if (!path.isAbsolute(file) || /^[\\/]{2}/.test(file)) return null
    const info = await stat(file).catch(() => null)
    if (!info?.isFile()) return null
    if (info.size > want.limit) throw want.tooLarge()
    return readFile(file).catch(() => null)
  },
})
