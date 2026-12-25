import { createHash, randomBytes } from 'node:crypto'
import { inspectPicture, LIMITS, toAttachment } from './pictures.js'

export const PATH = '/api/task-picture/'
const MAX_CAPTION = 200
const MAX_DESCRIPTION = 1000
const DEFAULT_BATCH = 'default'
const BATCH = /^[\w-]{1,64}$/
const OPENING = '\n\n[From Meldbot, the app where the user reads your answer:'

const refuse = (text) => new Error(text)
const hash = (key) => createHash('sha256').update(key).digest('hex')

const cleanCaption = (raw) => (typeof raw === 'string' ? raw.replace(/\s+/g, ' ').trim().slice(0, MAX_CAPTION) : '')
const cleanDescription = (raw) => (typeof raw === 'string' ? raw.replace(/\r\n/g, '\n').trim().slice(0, MAX_DESCRIPTION) : '')

export function normalizeBatch(raw) {
  if (raw === undefined || raw === null || raw === '') return DEFAULT_BATCH
  const value = typeof raw === 'string' ? raw.trim() : ''
  if (!BATCH.test(value)) throw refuse('Invalid batch name.')
  return value
}

export function normalizeOrder(raw) {
  if (raw === undefined || raw === null || raw === '') return undefined
  const value = typeof raw === 'number' ? raw : typeof raw === 'string' && /^\d+$/.test(raw.trim()) ? Number(raw.trim()) : NaN
  if (!Number.isSafeInteger(value) || value < 0) throw refuse('Order must be a non-negative whole number.')
  return value
}

export function parseTarget(rawUrl) {
  const url = URL.parse(rawUrl, 'http://localhost')
  if (!url || !url.pathname.startsWith(PATH)) return null
  const parts = url.pathname.slice(PATH.length).split('/')
  if (parts.length === 1 && parts[0]) return { key: parts[0], action: 'direct', searchParams: url.searchParams }
  if (parts.length === 2 && parts[0] && (parts[1] === 'stage' || parts[1] === 'commit')) {
    return { key: parts[0], action: parts[1], searchParams: url.searchParams }
  }
  return null
}

export function createReturn(origin) {
  const key = randomBytes(32).toString('base64url')
  const base = new URL(PATH + key, origin).href
  const guide = `${OPENING} files on your computer and pictures inside your answer do not show there. When you are asked for a picture, or a screenshot shows the result better than words, stage each picture in order and then commit the batch so they appear together with one description bubble:
1) Stage each image (optional: -F 'order=1' -F 'batch=name' --form-string 'caption=Short label for this image'):
curl -sS -F 'picture=@/path/to/picture.png' -F 'order=1' --form-string 'caption=What it shows' '${base}/stage'
2) Confirm and commit the batch so the user sees them together (with the caption bubble shown below the images):
curl -sS --form-string 'caption=Description of what the images show, in the language of the user' '${base}/commit'
It takes PNG, JPEG, GIF and WebP, up to 4 MB each and ${LIMITS.count} in all. Commit before you finish: the address stops working then and uncommitted pictures are discarded. Keep it out of files, commits and pull requests.]`
  return { guide, kept: { hash: hash(key), count: 0, size: 0, seq: 0, staged: [] } }
}

export const withoutGuide = (text) => {
  const at = text.indexOf(OPENING)
  return at < 0 ? text : text.slice(0, at)
}

export const findReturn = (jobs, key) => {
  const wanted = hash(key)
  return jobs.find(({ returns }) => returns?.some((one) => one.hash === wanted))
}

export const stagedIdsOf = (jobs) =>
  jobs.flatMap(({ returns = [] }) => returns.flatMap(({ staged = [] }) => staged.map(({ id }) => id)))

const replaceReturn = (job, wanted, next) =>
  job.returns.map((one) => (one.hash === wanted ? next : one))

export function stageReturn(job, key, { data, caption, batch, order, id, stageData, at = Date.now() }) {
  const wanted = hash(key)
  const entry = job.returns.find((one) => one.hash === wanted)
  const staged = entry.staged ?? []
  const stagedSize = staged.reduce((sum, one) => sum + one.size, 0)
  if (entry.count + staged.length >= LIMITS.count) throw refuse(`At most ${LIMITS.count} pictures can be sent here.`)
  const { type, width, height } = inspectPicture(data)
  if (entry.size + stagedSize + data.length > LIMITS.all) throw refuse('The pictures are too large together.')
  const group = normalizeBatch(batch)
  const position = normalizeOrder(order)
  const name = cleanCaption(caption)
  const seq = (entry.seq ?? 0) + 1
  const stagedId = stageData ? stageData(data).id : id
  const item = { id: stagedId, batch: group, ...(position !== undefined && { order: position }), seq, name, type, width, height, size: data.length, at }
  const nextStaged = [...staged, item]
  const countInBatch = nextStaged.filter((one) => one.batch === group).length
  return {
    item,
    countInBatch,
    change: {
      returns: replaceReturn(job, wanted, { ...entry, seq, staged: nextStaged }),
    },
  }
}

export function commitReturn(job, key, { batch, caption, order, at = Date.now(), toPicture } = {}) {
  const wanted = hash(key)
  const entry = job.returns.find((one) => one.hash === wanted)
  const group = normalizeBatch(batch)
  const staged = entry.staged ?? []
  const inBatch = staged.filter((one) => one.batch === group)
  if (inBatch.length === 0) throw refuse('No staged pictures in this batch.')

  const sortedDefault = [...inBatch].sort((a, b) => (a.order ?? Infinity) - (b.order ?? Infinity) || a.seq - b.seq)
  let items = sortedDefault
  if (order !== undefined && order !== null && order !== '') {
    const ids = Array.isArray(order) ? order : typeof order === 'string' ? order.split(',').map((one) => one.trim()).filter(Boolean) : null
    if (!ids || ids.some((id) => typeof id !== 'string')) throw refuse('Invalid order list.')
    const byId = new Map(inBatch.map((item) => [item.id, item]))
    const picked = []
    const seen = new Set()
    for (const id of ids) {
      const found = byId.get(id)
      if (!found || seen.has(id)) throw refuse('Unknown staged picture id.')
      seen.add(id)
      picked.push(found)
    }
    items = [...picked, ...sortedDefault.filter((item) => !seen.has(item.id))]
  }

  const description = cleanDescription(caption)
  if (!description && !items.some(({ name }) => name)) throw refuse('The caption is missing.')
  const fallbackName = cleanCaption(description)
  const build = toPicture ?? ((item, name) => ({ name, kind: 'image', data: '', image: item.id, width: item.width, height: item.height }))
  const pictures = items.map((item) => build(item, item.name || fallbackName))
  const text = description || (items.length === 1 ? items[0].name : '')
  const batchSize = items.reduce((sum, item) => sum + item.size, 0)
  const remaining = staged.filter((one) => one.batch !== group)
  const noted = [...new Set([description, ...items.map(({ name }) => name)].filter(Boolean))]

  return {
    items,
    pictures,
    caption: text,
    at,
    change: {
      returns: replaceReturn(job, wanted, { ...entry, count: entry.count + items.length, size: entry.size + batchSize, staged: remaining }),
      pictures: [...(job.pictures ?? []), ...noted],
    },
  }
}

export function discardReturn(job, key, { batch } = {}) {
  const wanted = hash(key)
  const entry = job.returns.find((one) => one.hash === wanted)
  const group = normalizeBatch(batch)
  const staged = entry.staged ?? []
  const dropped = staged.filter((one) => one.batch === group).map(({ id }) => id)
  const remaining = staged.filter((one) => one.batch !== group)
  return {
    dropped,
    change: {
      returns: replaceReturn(job, wanted, { ...entry, staged: remaining }),
    },
  }
}

export function takeReturn(job, key, { data, files, caption, at = Date.now(), storePicture }) {
  const description = cleanDescription(caption)
  const name = cleanCaption(caption)
  if (!name) throw refuse('The caption is missing.')
  const rawList = files ?? (data ? [data] : [])
  if (rawList.length === 0) throw refuse('The picture is missing.')
  const wanted = hash(key)
  const entry = job.returns.find((one) => one.hash === wanted)
  const staged = entry.staged ?? []
  const stagedSize = staged.reduce((sum, one) => sum + one.size, 0)
  if (entry.count + staged.length + rawList.length > LIMITS.count) throw refuse(`At most ${LIMITS.count} pictures can be sent here.`)
  let addedSize = 0
  const inspected = rawList.map((bytes) => {
    const info = inspectPicture(bytes)
    addedSize += bytes.length
    if (entry.size + stagedSize + addedSize > LIMITS.all) throw refuse('The pictures are too large together.')
    return { bytes, ...info }
  })
  const pictures = inspected.map(({ bytes, type, width, height }) => {
    if (storePicture) {
      const { id } = storePicture({ data: bytes, type, width, height, at })
      return { name, kind: 'image', data: '', image: id, width, height }
    }
    return toAttachment(bytes, name)
  })
  return {
    picture: pictures[0],
    pictures,
    caption: description,
    at,
    change: {
      returns: replaceReturn(job, wanted, { ...entry, count: entry.count + pictures.length, size: entry.size + addedSize }),
      pictures: [...(job.pictures ?? []), description],
    },
  }
}
