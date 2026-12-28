import { readFileSync } from 'node:fs'
import path from 'node:path'

export function readBuild(dist) {
  try {
    return readFileSync(path.join(dist, 'index.html'), 'utf8').match(/<meta name="build" content="([0-9a-f]+)"/)?.[1]
  } catch {
    return undefined
  }
}
