import { PATH } from '../core/returns.js'
import { LIMITS } from '../core/pictures.js'
import { ChatError } from '../core/ports.js'

const MAX_BODY = LIMITS.file + 64 * 1024

export const createReturns = (adapters) => async (req, res, next) => {
  if (!req.url.startsWith(PATH)) return next()
  const answer = (status, text) => res.writeHead(status, { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store', ...(status !== 200 && { connection: 'close' }) }).end(`${text}\n`)
  try {
    const key = req.url.slice(PATH.length)
    const refusal = req.headers.origin ? [403, 'Not allowed.']
      : req.method !== 'POST' ? [405, 'Send the picture with POST.']
      : !adapters.expects(key) ? [404, 'This address does not work, or no longer does.'] : undefined
    const chunks = []
    let size = 0
    for await (const chunk of req) {
      size += chunk.length
      if (size > MAX_BODY) return answer(413, 'This picture is too large (limit 4 MB).')
      if (!refusal) chunks.push(chunk)
    }
    if (refusal) return answer(...refusal)
    const form = await new Response(Buffer.concat(chunks), { headers: { 'content-type': req.headers['content-type'] ?? '' } }).formData().catch(() => undefined)
    const picture = form?.get('picture')
    if (!picture?.arrayBuffer) return answer(400, "Send a form with the file in `picture` and a text in `caption`: curl -F 'picture=@/path/to/picture.png' --form-string 'caption=What it shows'.")
    adapters.receive(key, { data: new Uint8Array(await picture.arrayBuffer()), caption: form.get('caption') })
    answer(200, 'The user can see it in the chat.')
  } catch (error) {
    if (res.headersSent || res.destroyed) return res.destroy()
    if (error instanceof ChatError || error?.constructor === Error) return answer(400, error.message)
    console.error(error)
    answer(500, 'This could not be done.')
  }
}
