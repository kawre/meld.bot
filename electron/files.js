// The app's own files in the user's profile. This folder also works alone, so it imports nothing from outside.
import { app } from 'electron'
import { existsSync, renameSync } from 'node:fs'
import path from 'node:path'

/** Names from before the project moved to English. */
const FORMER = { 'user.json': 'uzytkownik.json', 'servers.json': 'serwery.json' }

/** Path of the file; one saved under the former name is moved first. */
export function userFile(name) {
  const file = path.join(app.getPath('userData'), name)
  const former = path.join(app.getPath('userData'), FORMER[name])
  if (!existsSync(file) && existsSync(former)) renameSync(former, file)
  return file
}
