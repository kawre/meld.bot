// Programy dostawców na serwerze w kontenerze: użytkownik wybiera w aplikacji, które pobrać.
// Pobiera je ten sam użytkownik systemu, który je potem uruchamia, więc nie widzi bazy rozmów ani hasła serwera.
import { ChatError } from '../core/ports.js'
import { output } from './process.js'

const DONE = 'meldbot-gotowe'
const PATIENCE = 5 * 60_000
const npm = (name) => `npm install --global --prefix "$0" --cache "$tmp/npm" --no-fund --no-audit ${name}@latest`

/**
 * Oficjalne źródła i logowanie bez przeglądarki, bo serwer jej nie ma.
 * `shows` to kod, który program podaje do wpisania na stronie; pozostałe czekają na kod ze strony.
 */
export const PROGRAMS = {
  chatgpt: { name: 'codex', get: npm('@openai/codex'), login: 'codex login --device-auth', shows: /\b[A-Z0-9]{4}-[A-Z0-9]{4,6}\b/ },
  claude: { name: 'claude', get: npm('@anthropic-ai/claude-code'), login: 'claude auth login' },
  antigravity: {
    name: 'agy',
    // Zainstalowane agy aktualizuje się samo; instalator sprawdza sumę kontrolną.
    get: `curl -fsSL --proto '=https' -o "$tmp/agy.sh" https://antigravity.google/cli/install.sh && HOME="$tmp" bash "$tmp/agy.sh" --dir "$0/bin"`,
    login: 'agy login --no-browser',
  },
}

/**
 * @param {string} id konto z `PROGRAMS`
 * @param {{programs: string, folder: string, shell?: () => string}} options `programs` to folder na programy
 * @returns {() => Promise<void>} równoległe prośby, np. z dwóch urządzeń, czekają na to samo pobieranie
 */
export function createDownload(id, { programs, folder, shell = () => '/bin/bash' }) {
  const { name, get } = PROGRAMS[id]
  const script = `exec 2>&1; tmp=$(mktemp -d); trap 'rm -rf "$tmp"' EXIT; ${get} && test -x "$0/bin/${name}" && echo ${DONE}`
  let current = null

  async function download() {
    const text = await output({ label: name, command: shell, args: ['-c', script, programs], folder }, PATIENCE)
    if (text.trimEnd().endsWith(DONE)) return
    console.error(`Pobieranie ${name}:\n${text.slice(-2000)}`)
    throw new ChatError('network', `Nie udało się pobrać programu ${name}. Ponów za chwilę.`)
  }
  return () => (current ??= download().finally(() => (current = null)))
}
