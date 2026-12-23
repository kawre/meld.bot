// Subskrypcja Google przez oficjalne, niezmodyfikowane `agy acp`. Loguje się samo `agy`;
// Meldbot nigdy nie czyta ani nie przechowuje jego tokenów (tego zabrania regulamin Google).
import { ChatError } from '../core/ports.js'
import { createAcpProvider } from './acp.js'
import { findCommand, localApps, output, shared } from './process.js'

const LABEL = 'Antigravity'
const WINDOWS = { '5h': 'fiveHour', weekly: 'weekly' }

/** @returns {import('../core/ports.js').Provider & {stop(): void}} */
export function createAntigravity({
  folder,
  ask,
  computer,
  login = 'agy login',
  command = () => findCommand('agy', [localApps('agy', 'bin')]),
  args = ['acp'],
  usage = ['usage', '--json'],
}) {
  const provider = createAcpProvider({
    id: 'antigravity',
    label: LABEL,
    via: 'agy',
    login,
    install: 'https://antigravity.google/docs/getting-started/',
    note: computer
      ? 'Odpowiedzi zużywają limity Twojego konta. Agent pracuje na własnym komputerze i nie pyta tam o zgodę.'
      : 'Odpowiedzi zużywają limity Twojego konta. Przed poleceniem lub zapisem pliku agent pyta o zgodę, chyba że reguły agy na to pozwalają (domyślnie: folder tymczasowy).',
    command,
    args,
    folder,
    ask,
    computer,
    planOf: (session) => session._meta?.antigravity?.tier?.name,
  })

  /** Modele Gemini i pozostałe mają osobne limity, więc pokazujemy te, które są bliżej końca. */
  const limits = shared(async () => {
    const text = await output({ label: LABEL, command, args: usage, folder })
    try {
      const quotas = JSON.parse(text).command.data.groups.map(({ buckets }) =>
        Object.fromEntries(buckets.filter(({ window, remaining_fraction: left }) => WINDOWS[window] && Number.isFinite(left))
          .map(({ window, remaining_fraction: left, reset_time: resets }) =>
            [WINDOWS[window], { used: Math.round(100 * (1 - left)), resetsAt: resets ? Date.parse(resets) / 1000 : undefined }])))
      const most = (quota) => Math.max(0, ...Object.values(quota).map(({ used }) => used))
      return quotas.sort((a, b) => most(b) - most(a))[0] ?? {}
    } catch {
      throw new ChatError('model', 'Antigravity nie podało limitów. Zaktualizuj agy.')
    }
  })
  return { ...provider, limits }
}
