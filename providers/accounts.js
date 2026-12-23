// Dostawcy z kontem użytkownika: działają przez programy zalogowane na tym samym komputerze co serwer.
import path from 'node:path'
import { createAntigravity } from './antigravity.js'
import { createChatGPT } from './chatgpt.js'
import { createClaude } from './claude.js'

/** @param {{folder: string, ask: import('./consent.js').Ask}} options */
export const createAccounts = ({ folder, ask }) => [
  createChatGPT({ folder: path.join(folder, 'chatgpt'), ask }),
  createClaude({ folder: path.join(folder, 'claude'), ask }),
  createAntigravity({ folder: path.join(folder, 'antigravity'), ask }),
]
