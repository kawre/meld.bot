// The reader of PDFs: every document gets a thread of its own (pdf-worker.js), which can be ended at any moment.
import { Worker } from 'node:worker_threads'
import { ChatError } from '../core/ports.js'

/** What one document may take. What does not fit is reported as left out. */
const LIMITS = {
  pages: 500,
  /** Characters; the same as in a text file. */
  text: 400_000,
  pictures: 20,
  /** The longer side of a page picture, like that of a photo. */
  side: 1600,
  /** After this many milliseconds it finishes with what it has… */
  time: 30_000,
  /** …and after this many it is stopped, because a single page has taken them all. */
  end: 60_000,
  memory: 768 * 1024 * 1024,
}

const refusals = {
  // Interfaces from before the password field show this text, so it still says what to do there.
  locked: () => new ChatError('locked', 'This PDF is protected with a password. Save a copy without the password and attach that.'),
  'wrong-password': () => new ChatError('wrong-password', 'Wrong password. Try again.'),
  damaged: () => new ChatError('invalid', 'This file could not be opened as a PDF. It may be damaged.'),
  broken: () => new ChatError('invalid', 'This PDF could not be read. It may be damaged or too complicated.'),
}

/** @returns {import('../core/ports.js').PdfReader} */
export function createPdfReader(changes = {}) {
  const limits = { ...LIMITS, ...changes }
  // One at a time: a few large documents at once could take all the memory.
  let last = Promise.resolve()

  async function read(bytes, password) {
    const worker = new Worker(new URL('./pdf-worker.js', import.meta.url), {
      workerData: { bytes, password, limits }, env: {}, execArgv: [], resourceLimits: { maxOldGenerationSizeMb: 256 },
    })
    let timer
    try {
      const { reading, refused } = await new Promise((resolve) => {
        const fail = () => resolve({ refused: 'broken' })
        timer = setTimeout(fail, limits.end)
        worker.once('message', resolve).once('error', fail).once('exit', fail)
      })
      if (!reading) throw refusals[refused]()
      return reading
    } finally {
      clearTimeout(timer)
      await worker.terminate()
    }
  }

  return {
    read(bytes, password) {
      const turn = last.then(() => read(bytes, password))
      last = turn.catch(() => {})
      return turn
    },
  }
}
