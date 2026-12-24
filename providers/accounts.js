// Providers with a user account: they work through programs signed in on the same computer as the server.
import path from 'node:path'
import { createAntigravity } from './antigravity.js'
import { createChatGPT } from './chatgpt.js'
import { createClaude } from './claude.js'
import { createDownload, PROGRAMS } from './programs.js'
import { createSignIn } from './signin.js'

const ACCOUNTS = { chatgpt: createChatGPT, claude: createClaude, antigravity: createAntigravity }

/**
 * @param {object} options
 * @param {string} options.folder
 * @param {import('./consent.js').Ask} options.ask
 * @param {string} [options.computer] address of the tools of the agents' separate computer
 * @param {string} [options.programs] folder for programs the user downloads and signs in to in the app; without it they do so themselves in a terminal
 */
export const createAccounts = ({ folder, ask, computer, programs }) =>
  Object.entries(ACCOUNTS).map(([id, create]) => {
    // The programs run in this folder, and a relative path would then lead somewhere else.
    const own = path.resolve(folder, id)
    if (!programs) return create({ folder: own, ask, computer })
    return {
      ...create({ folder: own, ask, computer, login: '' }),
      login: PROGRAMS[id].login,
      download: createDownload(id, { programs, folder: own }),
      signIn: createSignIn(id, { folder: own }),
    }
  })
