// Provider programs on the container server: the user picks in the app which ones to download.
// They are downloaded by the same system user that later runs them, so it cannot see the chat database or the server password.
import { ChatError } from '../core/ports.js'
import { output } from './process.js'

const DONE = 'meldbot-gotowe'
const PATIENCE = 5 * 60_000
const npm = (name) => `npm install --global --prefix "$0" --cache "$tmp/npm" --no-fund --no-audit ${name}@latest`

/**
 * Official sources and a browserless sign-in, because the server has no browser.
 * `shows` is the code the program gives you to type on the page; the others wait for a code from the page.
 */
export const PROGRAMS = {
  chatgpt: { name: 'codex', get: npm('@openai/codex'), login: 'codex login --device-auth', shows: /\b[A-Z0-9]{4}-[A-Z0-9]{4,6}\b/ },
  claude: { name: 'claude', get: npm('@anthropic-ai/claude-code'), login: 'claude auth login' },
  antigravity: {
    name: 'agy',
    // An installed agy updates itself; the installer verifies the checksum.
    get: `curl -fsSL --proto '=https' -o "$tmp/agy.sh" https://antigravity.google/cli/install.sh && HOME="$tmp" bash "$tmp/agy.sh" --dir "$0/bin"`,
    login: 'agy login --no-browser',
  },
}

/**
 * @param {string} id an account from `PROGRAMS`
 * @param {{programs: string, folder: string, shell?: () => string}} options `programs` is the folder for programs
 * @returns {() => Promise<void>} parallel requests, e.g. from two devices, wait for the same download
 */
export function createDownload(id, { programs, folder, shell = () => '/bin/bash' }) {
  const { name, get } = PROGRAMS[id]
  const script = `exec 2>&1; tmp=$(mktemp -d); trap 'rm -rf "$tmp"' EXIT; ${get} && test -x "$0/bin/${name}" && echo ${DONE}`
  let current = null

  async function download() {
    const text = await output({ label: name, command: shell, args: ['-c', script, programs], folder }, PATIENCE)
    if (text.trimEnd().endsWith(DONE)) return
    console.error(`Pobieranie ${name}:\n${text.slice(-2000)}`)
    throw new ChatError('network', `Could not download ${name}. Try again in a moment.`)
  }
  return () => (current ??= download().finally(() => (current = null)))
}
