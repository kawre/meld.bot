// Run by install.sh: brings the programs the user has already chosen up to date. Downloads nothing new.
import { existsSync } from 'node:fs'
import path from 'node:path'
import { createDownload, PROGRAMS } from '../providers/programs.js'

const { MELDBOT_PROGRAMS: programs, MELDBOT_AGENT_WORK: work } = process.env
const chosen = Object.entries(PROGRAMS).filter(([, { name }]) => existsSync(path.join(programs, 'bin', name)))
const results = await Promise.allSettled(chosen.map(([id]) => createDownload(id, { programs, folder: path.join(work, id) })()))
if (results.some(({ status }) => status === 'rejected')) process.exitCode = 1
