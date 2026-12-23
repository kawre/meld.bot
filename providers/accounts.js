// Dostawcy z kontem użytkownika: działają przez programy zalogowane na tym samym komputerze co serwer.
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
 * @param {string} [options.computer] adres narzędzi osobnego komputera agentów
 * @param {string} [options.programs] folder na programy, które użytkownik pobiera i do których loguje się w aplikacji; bez niego robi to sam w terminalu
 */
export const createAccounts = ({ folder, ask, computer, programs }) =>
  Object.entries(ACCOUNTS).map(([id, create]) => {
    const own = path.join(folder, id)
    if (!programs) return create({ folder: own, ask, computer })
    return {
      ...create({ folder: own, ask, computer, login: '' }),
      login: PROGRAMS[id].login,
      download: createDownload(id, { programs, folder: own }),
      signIn: createSignIn(id, { folder: own }),
    }
  })
