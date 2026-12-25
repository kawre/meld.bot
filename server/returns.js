import { parseTarget, PATH } from '../core/returns.js'
import { LIMITS } from '../core/pictures.js'
import { ChatError } from '../core/ports.js'

const MAX_STAGE_BODY = LIMITS.file + 64 * 1024
const MAX_DIRECT_BODY = LIMITS.all + 256 * 1024
const MAX_COMMIT_BODY = 64 * 1024

async function readCommitInput(chunks, contentType, searchParams) {
  const raw = Buffer.concat(chunks)
  const queryBatch = searchParams.get('batch') ?? undefined
  if (raw.length === 0) return { batch: queryBatch }
  const type = (contentType ?? '').toLowerCase()
  if (type.startsWith('application/json')) {
    let body
    try {
      body = JSON.parse(raw.toString('utf8'))
    } catch {
      throw new Error('Invalid JSON body.')
    }
    if (!body || typeof body !== 'object') throw new Error('Invalid JSON body.')
    return {
      batch: body.batch ?? queryBatch,
      caption: body.caption ?? body.description,
      order: body.order,
    }
  }
  if (type.startsWith('application/x-www-form-urlencoded')) {
    const params = new URLSearchParams(raw.toString('utf8'))
    return {
      batch: params.get('batch') ?? queryBatch,
      caption: params.get('caption') ?? params.get('description') ?? undefined,
      order: params.get('order') ?? undefined,
    }
  }
  if (type.startsWith('multipart/form-data')) {
    const form = await new Response(raw, { headers: { 'content-type': contentType } }).formData().catch(() => undefined)
    if (!form) throw new Error('Invalid form data.')
    return {
      batch: form.get('batch') ?? queryBatch,
      caption: form.get('caption') ?? form.get('description') ?? undefined,
      order: form.get('order') ?? undefined,
    }
  }
  return { batch: queryBatch, caption: raw.toString('utf8') }
}

const handedOver = (pictures) => `Handed over with your captions (${pictures.map(({ id }) => id).join(', ')}). The agent that gave you this work shows ${pictures.length === 1 ? 'it' : 'them'} to the user.`

export const createReturns = (adapters) => async (req, res, next) => {
  if (!req.url.startsWith(PATH)) return next()
  const wantsJson = Boolean(req.headers.accept?.includes('application/json'))
  const answer = (status, text, payload) => {
    const headers = {
      'content-type': wantsJson && payload ? 'application/json; charset=utf-8' : 'text/plain; charset=utf-8',
      'cache-control': 'no-store',
      ...(status !== 200 && { connection: 'close' }),
    }
    res.writeHead(status, headers).end(wantsJson && payload ? JSON.stringify(payload) : `${text}\n`)
  }
  try {
    const target = parseTarget(req.url)
    const allowedMethods = target?.action === 'stage' ? ['POST', 'DELETE'] : ['POST']
    const refusal = req.headers.origin ? [403, 'Not allowed.']
      : !target ? [404, 'This address does not work, or no longer does.']
      : !allowedMethods.includes(req.method) ? [405, target.action === 'stage' ? 'Use POST to stage or DELETE to discard.' : 'Send the request with POST.']
      : !adapters.expects(target.key) ? [404, 'This address does not work, or no longer does.'] : undefined

    const maxBody = target?.action === 'commit' ? MAX_COMMIT_BODY : target?.action === 'direct' ? MAX_DIRECT_BODY : MAX_STAGE_BODY
    const chunks = []
    let size = 0
    for await (const chunk of req) {
      size += chunk.length
      if (size > maxBody) return answer(413, 'This picture is too large (limit 4 MB).')
      if (!refusal) chunks.push(chunk)
    }
    if (refusal) return answer(...refusal)

    if (target.action === 'stage' && req.method === 'DELETE') {
      const { dropped } = adapters.discard(target.key, { batch: target.searchParams.get('batch') ?? undefined })
      return answer(200, `Discarded ${dropped.length} staged picture(s).`, { discarded: dropped.length })
    }

    if (target.action === 'commit') {
      const input = await readCommitInput(chunks, req.headers['content-type'], target.searchParams)
      const { pictures, caption } = adapters.commit(target.key, input)
      return answer(200, handedOver(pictures), { count: pictures.length, ids: pictures.map(({ id }) => id), caption })
    }

    const form = await new Response(Buffer.concat(chunks), { headers: { 'content-type': req.headers['content-type'] ?? '' } }).formData().catch(() => undefined)
    const entries = form ? form.getAll('picture').filter((one) => one?.arrayBuffer) : []

    if (target.action === 'stage') {
      if (entries.length !== 1) return answer(400, "Send a form with one file in `picture`: curl -F 'picture=@/path/to/picture.png' -F 'order=1' --form-string 'caption=What it shows'.")
      const data = new Uint8Array(await entries[0].arrayBuffer())
      const { item, countInBatch } = adapters.stage(target.key, {
        data,
        caption: form.get('caption') ?? undefined,
        batch: form.get('batch') ?? target.searchParams.get('batch') ?? undefined,
        order: form.get('order') ?? undefined,
      })
      return answer(
        200,
        `Staged picture #${countInBatch} in batch "${item.batch}" (id: ${item.id}). Commit the batch to hand it over.`,
        { id: item.id, batch: item.batch, count: countInBatch, ...(item.order !== undefined && { order: item.order }) },
      )
    }

    if (entries.length === 0) return answer(400, "Send a form with the file in `picture` and a text in `caption`: curl -F 'picture=@/path/to/picture.png' --form-string 'caption=What it shows'.")
    const files = await Promise.all(entries.map(async (entry) => new Uint8Array(await entry.arrayBuffer())))
    const { pictures } = adapters.receive(target.key, { files, caption: form.get('caption') })
    answer(200, handedOver(pictures), { count: pictures.length, ids: pictures.map(({ id }) => id) })
  } catch (error) {
    if (res.headersSent || res.destroyed) return res.destroy()
    if (error instanceof ChatError || (error?.constructor === Error && error.code === undefined)) return answer(400, error.message)
    console.error(error)
    answer(500, 'This could not be done.')
  }
}
