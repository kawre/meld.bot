// Pictures that a program makes and leaves in a folder of its own, without sending them.
import { lstatSync, readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { LIMITS } from '../core/pictures.js'
import { output } from './process.js'

/** A file this fresh may still be being written. */
const SETTLED = 200

/** New pictures lying directly in the folder; `fresh` ones are not ready yet, and those without `data` are not for showing. What the user attached and working copies are in folders whose names start with a dot. */
function look(folder, known) {
  let names = []
  try {
    names = readdirSync(folder)
  } catch {
    // It appears with the first picture.
  }
  return names.filter((name) => /\.(png|jpe?g|webp|gif)$/i.test(name) && !known.includes(name)).flatMap((name) => {
    const file = path.join(folder, name)
    // A link could lead anywhere on this computer.
    const info = lstatSync(file)
    if (!info.isFile() || info.size > LIMITS.file) return [{ name }]
    return Date.now() - info.mtimeMs < SETTLED ? [{ name, fresh: true }] : [{ name, data: readFileSync(file).toString('base64') }]
  })
}

/** In the container only the programs' own user can read that folder, so a small program running as that user looks into it. */
async function lookAsThem(folder, known) {
  const text = await output({ label: 'Node.js', command: () => process.execPath, args: [fileURLToPath(import.meta.url), folder, ...known], folder: process.env.MELDBOT_AGENT_WORK ?? folder })
  return JSON.parse(text)
}

/** "red_apple_1798067551809.jpg" is "red apple". */
const captionOf = (name) => name.replace(/\.\w+$/, '').replace(/[_-]+\d{6,}$/, '').replace(/[_-]+/g, ' ').trim() || name

/** @param {string} folder of one session of the program */
export function createGallery(folder, find = process.env.MELDBOT_AGENT_HOME ? lookAsThem : look) {
  const known = []
  let last = Promise.resolve([])
  async function take(patient) {
    const all = await find(folder, known)
    const found = all.filter(({ fresh }) => !fresh)
    known.push(...found.map(({ name }) => name))
    const pictures = found.filter(({ data }) => data).map(({ name, data }) => ({ name: captionOf(name), data: Buffer.from(data, 'base64') }))
    if (!patient || found.length === all.length) return pictures
    await new Promise((resolve) => setTimeout(resolve, SETTLED))
    return [...pictures, ...await take(true)]
  }
  return {
    /** Pictures that have come since the last time, each once. `patient` also waits for one just being written. */
    take(patient = false) {
      last = last.then(() => take(patient)).catch((error) => {
        console.error(error)
        return []
      })
      return last
    },
  }
}

if (import.meta.main) process.stdout.write(JSON.stringify(look(process.argv[2], process.argv.slice(3))))
