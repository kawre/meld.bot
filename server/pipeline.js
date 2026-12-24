import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { ChatError } from '../core/ports.js'
import { createScriptRunner } from './script.js'

const SDK = readFileSync(new URL('./pipeline/meldbot.py', import.meta.url), 'utf8')
const BOOT = "import sys,json;t=json.loads(sys.stdin.buffer.read());exec(compile(t['sdk'],'meldbot.py','exec'),{'__name__':'boot','task':t})"
const MAX_OUT = 1024 * 1024
const NO_PYTHON = 'Workflows need Python 3 on the computer Meldbot runs on.'

function findPython() {
  const wanted = process.env.MELDBOT_PYTHON
  const candidates = wanted ? [[wanted]] : process.platform === 'win32' ? [['py', '-3'], ['python'], ['python3']] : [['python3'], ['python']]
  for (const [file, ...args] of candidates) {
    try {
      const found = execFileSync(file, [...args, '-c', 'import sys;assert sys.version_info>=(3,9);print(sys.executable)'], { encoding: 'utf8', timeout: 10_000, windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] })
      return found.trim()
    } catch {
      continue
    }
  }
  throw new ChatError('setup', NO_PYTHON)
}

export function createPipeline({ computer, run, home, ...options } = {}) {
  const script = run ?? createScriptRunner({ computer, maxOut: MAX_OUT, ...options })
  let python
  async function invoke(task, signal) {
    const input = JSON.stringify({ ...task, sdk: SDK, ...(home && { home }) })
    const program = computer ? { command: `python3 -I -c "${BOOT}"` } : { program: [python ??= findPython(), '-I', '-X', 'utf8', '-c', BOOT] }
    const { text } = await script({ ...program, input }, signal)
    try {
      return JSON.parse(text)
    } catch {
      throw new ChatError('model', 'The result of this step was too long. Save it to a file in the folder of the run and return only its name.')
    }
  }
  return {
    sandboxed: Boolean(computer),
    plan: (files, signal) => invoke({ do: 'plan', files }, signal),
    async step({ workflow, run, files, step, given, memory }, signal) {
      const { error, ...result } = await invoke({ do: 'step', workflow, run, files, step, given, memory }, signal)
      if (error) throw Object.assign(new ChatError('model', `The script failed: ${error}`), { log: result.log })
      return result
    },
    log: async ({ workflow, run, step }) => (await invoke({ do: 'log', workflow, run, step })).log,
    clean: (workflow, keep) => invoke({ do: 'clean', workflow, keep }),
  }
}
