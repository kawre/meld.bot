// Interface files from dist/ for the app:// protocol.
import { net } from 'electron'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { CSP } from '../server/csp.js'

const dist = path.join(import.meta.dirname, '../dist')

/** @param {string} page the file opened at the bare address */
export async function servePage(request, page) {
  try {
    const { pathname } = new URL(request.url)
    const file = path.join(dist, pathname === '/' ? page : decodeURIComponent(pathname))
    if (!file.startsWith(dist + path.sep)) return new Response(null, { status: 404 })
    const response = await net.fetch(pathToFileURL(file).href)
    const headers = new Headers(response.headers)
    headers.set('content-security-policy', CSP)
    return new Response(response.body, { status: response.status, headers })
  } catch {
    return new Response(null, { status: 404 })
  }
}
