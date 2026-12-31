import { isPlain } from './plain.js'
import { redact } from './secrets.js'

export const LIMITS = { detail: 300, text: 2000, reply: 100_000, group: 20 }
const READ = 20_000

const isOver = ({ state }) => ['done', 'failed', 'refused'].includes(state)
const toText = (value) => (typeof value === 'string' ? value : value === undefined || value === null ? '' : JSON.stringify(value, null, 1))
const cutAt = (text, limit) => text.slice(0, limit).replace(/[\ud800-\udbff]$/, '')

export function createTrail({ report, now, hide = (data) => data }) {
  const known = new Map()
  let left = LIMITS.reply

  function shorten(value, limit) {
    const text = toText(value)
    const clean = redact(hide(cutAt(text, READ)))
    return { text: cutAt(clean, limit), cut: clean.length > limit || text.length > READ }
  }

  return function record({ id, agent, kind, detail, target, state, input, result, marked, thread }) {
    const before = known.get(id)
    if (!before && !kind) return
    const next = { at: now(), detail: '', ...before, id, agent, ...(kind && { kind }), ...(target && { target }), ...(marked && { marked }), ...(thread && { thread }) }
    if (detail) next.detail = shorten(detail, LIMITS.detail).text.replace(/\s+/g, ' ').trim()
    if (!before || !isOver(before)) next.state = state ?? before?.state ?? 'working'
    for (const [part, value] of Object.entries({ input, result })) {
      if (value === undefined || (part === 'result' && next.state === 'refused')) continue
      const { text, cut } = shorten(value, Math.min(LIMITS.text, left + (before?.[part]?.length ?? 0)))
      left += (before?.[part]?.length ?? 0) - text.length
      if (text) next[part] = text
      if (cut) next.cut = true
    }
    if (isOver(next) && !next.ended) next.ended = now()
    known.set(id, next)
    report(next)
  }
}

const COSMETIC = new Set(['show_status', 'express', 'react', 'show_choice'])
const HARMLESS = new Set([...COSMETIC, 'read_skill', 'rename_chat', 'search_chat', 'list_files', 'read_file', 'read_app', 'read_workflow', 'read_run', 'read_try', 'show_task_pictures'])
const ASKING = new Set(['use_app', 'start_task', 'message_task', 'stop_task', 'archive_task', 'change_app', 'create_workflow', 'run_workflow', 'request_token', 'open_locked_file'])
export const isRoutine = (tool) => !HARMLESS.has(tool) && !ASKING.has(tool)

const join = (...parts) => parts.filter((part) => typeof part === 'string' && part).join(': ')
const wishOf = ({ name, title, agent, group, chat }) => [name, title, agent, group, chat].find((part) => typeof part === 'string') ?? ''
const OWN = {
  read_skill: ({ name }) => ['skill', name],
  rename_chat: ({ title }) => ['title', title],
  search_chat: ({ words }) => ['search_chat', words],
  list_files: () => ['list_files', ''],
  read_file: ({ name }) => ['read_file', name],
  write_file: ({ name, path }) => (path === undefined ? ['write_file', name] : ['edit_workflow', path]),
  delete_file: ({ name }) => ['delete_file', name],
  show_image: ({ address, file }) => ['show_image', address ?? file],
  use_token: ({ token, method = 'GET', url }) => ['token', join(token, [method, url].filter(Boolean).join(' '))],
  reveal_token: ({ token }) => ['reveal_token', token],
  request_token: ({ kind, name }) => [kind === 'password' ? 'request_password' : 'request_token', name],
  open_locked_file: ({ address, file }) => ['open_locked_file', address ?? file],
  find_app_action: ({ app, query }) => ['find_app_action', join(app, query)],
  use_app: ({ app, action }) => ['app', join(app, action)],
  list_tasks: ({ project }) => ['list_tasks', project],
  start_task: ({ project, title }) => ['start_task', join(project, title)],
  read_task: ({ task }) => ['read_task', task],
  message_task: ({ task, message }) => ['message_task', join(task, message)],
  stop_task: ({ task }) => ['stop_task', task],
  archive_task: ({ task }) => ['archive_task', task],
  show_task_pictures: ({ caption }) => ['show_task_pictures', caption],
  read_app: ({ about }) => ['read_app', about],
  change_app: ({ action, ...input }) => [typeof action === 'string' ? action : 'tool', wishOf(input)],
  create_workflow: ({ name }) => ['create_workflow', name],
  run_workflow: ({ workflow }) => ['workflow', workflow],
  schedule_workflow: ({ workflow }) => ['schedule_workflow', workflow],
  request_workflow_edit: ({ workflow, change }) => ['request_workflow_edit', join(workflow, change)],
  read_workflow: () => ['read_workflow', ''],
  edit_file: ({ path }) => ['edit_workflow', path],
  remove_file: ({ path }) => ['edit_workflow', path],
  try_step: ({ step }) => ['try_step', step],
  read_try: ({ step }) => ['read_run', step],
  test_workflow: ({ from }) => ['test_workflow', from],
  clear_memory: () => ['clear_memory', ''],
  read_run: ({ step, run }) => ['read_run', step ?? run],
}

export function describeOwn(tool, input) {
  if (COSMETIC.has(tool)) return null
  const [kind, detail] = Object.hasOwn(OWN, tool) ? OWN[tool](Object(input)) : ['tool', tool]
  return { kind, detail: typeof detail === 'string' ? detail : '' }
}

const TITLES = {
  write_file: 'wants to change its files',
  delete_file: 'wants to change its files',
  show_image: 'wants to load a picture from the web',
  use_token: 'wants to use a private token',
  reveal_token: 'wants to read a private token',
  request_token: 'asks for a private token',
  open_locked_file: 'wants to open a locked file',
  find_app_action: 'wants to look into a connected app',
  list_tasks: 'wants to look into another program',
  read_task: 'wants to look into another program',
  schedule_workflow: 'wants to set a schedule',
  request_workflow_edit: 'wants to change a workflow',
  edit_file: 'wants to change a workflow',
  remove_file: 'wants to change a workflow',
  clear_memory: 'wants to change a workflow',
  try_step: 'wants to run a workflow',
  test_workflow: 'wants to run a workflow',
}
export const titleOf = (tool, input) =>
  tool === 'write_file' && Object(input).path !== undefined ? TITLES.edit_file
    : tool === 'request_token' && Object(input).kind === 'password' ? 'asks for a password to files' : TITLES[tool] ?? 'wants to use a tool'

export function showGiven(input) {
  return Object.entries(input).map(([label, value]) => {
    const text = toText(value)
    if (!isPlain(text)) throw new Error(`\`${label}\` has invisible characters or long empty gaps, which the user could not see. Remove them and try again.`)
    return { label: `${label}:`, value: text.length > READ ? `${cutAt(text, READ)}\n[… ${text.length - READ}]` : text || '""' }
  })
}

const STATES = ['waiting', 'working', 'done', 'failed', 'refused']
export const readDeeds = (deeds) => deeds.flatMap(({ id, agent, kind, detail, state, at, ended, input, result, cut, thread }) => ([id, agent, kind].every((one) => typeof one === 'string') ? [{
  id, agent, kind: kind.slice(0, 40), detail: String(detail ?? '').slice(0, LIMITS.detail), at: Number(at) || 0,
  state: ['waiting', 'working'].includes(state) || !STATES.includes(state) ? 'failed' : state,
  ...(Number.isFinite(ended) && { ended }),
  ...(typeof input === 'string' && { input: input.slice(0, LIMITS.text) }),
  ...(typeof result === 'string' && { result: result.slice(0, LIMITS.text) }),
  ...(cut === true && { cut }),
  ...(typeof thread === 'string' && { thread: thread.slice(0, 64) }),
}] : []))
