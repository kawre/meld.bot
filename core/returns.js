import { createHash, randomBytes } from 'node:crypto'
import { LIMITS, toAttachment } from './pictures.js'

export const PATH = '/api/task-picture/'
const MAX_CAPTION = 200
const OPENING = '\n\n[From Meldbot, the app where the user reads your answer:'

const refuse = (text) => new Error(text)
const hash = (key) => createHash('sha256').update(key).digest('hex')

export function createReturn(origin) {
  const key = randomBytes(32).toString('base64url')
  const guide = `${OPENING} files on your computer and pictures inside your answer do not show there. When you are asked for a picture, or a screenshot shows the result better than words, send the file with: curl -sS -F 'picture=@/path/to/picture.png' --form-string 'caption=What it shows, in the language of the user' '${new URL(PATH + key, origin).href}' It takes PNG, JPEG, GIF and WebP, up to 4 MB each and ${LIMITS.count} in all, and answers whether the user can see it. Send pictures before you finish: the address stops working then. Keep it out of files, commits and pull requests.]`
  return { guide, kept: { hash: hash(key), count: 0, size: 0 } }
}

export const withoutGuide = (text) => {
  const at = text.indexOf(OPENING)
  return at < 0 ? text : text.slice(0, at)
}

export const findReturn = (jobs, key) => {
  const wanted = hash(key)
  return jobs.find(({ returns }) => returns?.some((one) => one.hash === wanted))
}

export function takeReturn(job, key, { data, caption }) {
  const name = typeof caption === 'string' ? caption.replace(/\s+/g, ' ').trim().slice(0, MAX_CAPTION) : ''
  if (!name) throw refuse('The caption is missing.')
  const wanted = hash(key)
  const { count, size } = job.returns.find((one) => one.hash === wanted)
  if (count >= LIMITS.count) throw refuse(`At most ${LIMITS.count} pictures can be sent here.`)
  const picture = toAttachment(data, name)
  if (size + data.length > LIMITS.all) throw refuse('The pictures are too large together.')
  return {
    picture,
    change: {
      returns: job.returns.map((one) => (one.hash === wanted ? { ...one, count: count + 1, size: size + data.length } : one)),
      pictures: [...(job.pictures ?? []), name],
    },
  }
}
