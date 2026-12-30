// A Google subscription through the official, unmodified `agy acp`. `agy` signs in by itself;
// Meldbot never reads or stores its tokens (Google's terms forbid that).
import os from 'node:os'
import path from 'node:path'
import { ChatError } from '../core/ports.js'
import { createAcpProvider } from './acp.js'
import { findCommand, localApps, output, shared } from './process.js'

const LABEL = 'Antigravity'
/** `agy` only writes the path of a picture it has made, and that leads nowhere on the user's devices. */
const picturesOf = (session) => path.join(process.env.MELDBOT_AGENT_HOME || os.homedir(), '.gemini', 'antigravity-cli', 'brain', session)
const EARLY_COMPACT = /gemini[ _-]?4[ _-](neon|hydrogen)/i
const EARLY_COMPACT_AT = 512_000
const WINDOWS = { '5h': 'fiveHour', weekly: 'weekly' }

/** @returns {import('../core/ports.js').Provider & {stop(): void}} */
export function createAntigravity({
  folder,
  ask,
  computer,
  login = 'agy login',
  command = () => findCommand('agy', [localApps('agy', 'bin')]),
  args = ['acp'],
  pictures = picturesOf,
  usage = ['usage', '--json'],
}) {
  const provider = createAcpProvider({
    id: 'antigravity',
    label: LABEL,
    via: 'agy',
    login,
    install: 'https://antigravity.google/docs/getting-started/',
    note: computer
      ? "Replies use up your account's limits. The agent works on its own computer and does not ask for permission there."
      : "Replies use up your account's limits. Without full access the agent asks for permission before running a command or writing a file, unless agy's rules allow it (by default: the temporary folder).",
    command,
    args,
    folder,
    ask,
    computer,
    picturesOf: pictures,
    compactsAt: (window, model) => (EARLY_COMPACT.test(model) ? Math.min(window, EARLY_COMPACT_AT) : window),
    system: ({ agentCapabilities: can }, append) =>
      can?._meta?.antigravity?.systemPrompt?.append ? { antigravity: { systemPrompt: { append } } } : undefined,
    planOf: (session) => session._meta?.antigravity?.tier?.name,
  })

  /** Gemini models and the others have separate limits, so we show whichever is closer to running out. */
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
      throw new ChatError('model', 'Antigravity reported no limits. Update agy.')
    }
  })
  return { ...provider, limits }
}
