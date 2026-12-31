import type { IconName } from '../design/icons.ts'
import { t, type Text } from '../i18n/index.ts'
import type { Chat, Deed, Message, TaskReference } from '../types.ts'
import { taskOf } from './chatTasks.ts'
import { plainAction } from './technical.ts'
import { mainOf } from './threads.ts'

export const deedStates: Record<Deed['state'], Text> = {
  waiting: 'waiting for your approval',
  working: 'running',
  done: 'done',
  failed: 'failed',
  refused: 'refused',
}

const icons = {
  search: 'search', find_app_action: 'search', search_chat: 'search',
  browser: 'browser', command: 'command',
  files: 'file', list_files: 'file', read_file: 'file', write_file: 'file', delete_file: 'file', show_image: 'file', show_task_pictures: 'file', make_image: 'file',
  skill: 'skill', save_skill: 'skill', remove_skill: 'skill',
  agent: 'agent', message_agent: 'agent', message_task: 'agent',
  token: 'token', reveal_token: 'token', request_token: 'token', request_password: 'token', open_locked_file: 'file',
  app: 'connections', list_tasks: 'connections', start_task: 'connections', read_task: 'connections', stop_task: 'connections', archive_task: 'connections',
  open_thread: 'newChat', message_thread: 'fromMain', tell_main_chat: 'toMain', archive_chat: 'archive',
  title: 'rename', set_chat_title: 'rename', set_thread: 'edit',
} as const satisfies Record<string, IconName>

export const iconOf = ({ kind }: Pick<Deed, 'kind'>) =>
  Object.hasOwn(icons, kind) ? icons[kind as keyof typeof icons] : kind.includes('workflow') || ['try_step', 'read_run', 'clear_memory'].includes(kind) ? 'workflow' : 'tool'

const CHANGES = ['open_thread', 'message_thread', 'tell_main_chat', 'archive_chat', 'set_model', 'set_thread', 'create_agent', 'edit_agent', 'remove_agent', 'set_instructions', 'save_skill', 'remove_skill', 'new_chat', 'set_chat_title', 'branch_chat', 'remove_chat', 'restore_chat', 'stop_reply', 'place_agent', 'edit_group', 'remove_group']
const NEWS = new Set([
  ...CHANGES, 'agent', 'message_agent', 'start_task', 'message_task', 'stop_task', 'archive_task', 'app', 'reveal_token', 'request_token', 'request_password', 'open_locked_file', 'delete_file',
  'workflow', 'create_workflow', 'request_workflow_edit', 'schedule_workflow', 'clear_memory',
])
export const isNews = ({ kind, thread }: Pick<Deed, 'kind' | 'thread'>) => NEWS.has(kind) || Boolean(thread)

const PLAIN = new Set(['open_thread', 'message_thread', 'archive_chat', 'set_model', 'set_thread', 'search', 'search_chat', 'skill', 'title', 'read_file', 'write_file', 'delete_file', 'reveal_token', 'request_token', 'request_password', 'create_workflow', 'create_agent', 'set_chat_title', 'workflow', 'schedule_workflow'])
const ABOUT_AGENT = new Set(['edit_agent', 'remove_agent', 'set_instructions', 'place_agent'])
const hostOf = (address: string) => /^https?:\/\/(?:[^/?#]*@)?(?:www\.)?([^/?#:]+)/i.exec(address)?.[1] ?? ''
const fileOf = (path: string) => path.split(/[\\/]/).at(-1)!

export function plainDetail({ kind, detail }: Pick<Deed, 'kind' | 'detail'>, nameOf = (id: string): string | undefined => id) {
  if (PLAIN.has(kind)) return detail
  if (kind === 'browser') return hostOf(detail)
  if (kind === 'show_image' || kind === 'open_locked_file') return hostOf(detail) || fileOf(detail)
  if (kind === 'files') return detail.split(', ').map(fileOf).join(', ')
  if (ABOUT_AGENT.has(kind)) return nameOf(detail) ?? ''
  const [name, ...rest] = detail.split(': ')
  if (kind === 'message_agent') return [nameOf(name) ?? name, rest.join(': ')].filter(Boolean).join(': ')
  if (kind === 'start_task') return rest.join(': ')
  if (kind === 'request_workflow_edit') return name
  if (kind === 'token' || kind === 'find_app_action') return name
  if (kind === 'app') return [name, rest.length > 0 && plainAction(name, rest.join(': '))].filter(Boolean).join(': ')
  return ''
}

const ON_CHAT = new Set(['message_thread', 'set_thread', 'archive_chat', 'set_chat_title', 'restore_chat', 'stop_reply'])
const MACHINE_ID = /^(?=.*\d)[\da-z]+(?:-[\da-z]+)+$/i

/** The chat an action or a notice is about, when it is still there. */
export function chatOf({ thread, kind = '', detail = '' }: { thread?: string; kind?: string; detail?: string }, chats: Chat[]) {
  if (thread) return chats.find(({ id }) => id === thread)
  if (kind === 'tell_main_chat') return mainOf(chats)
  if (!ON_CHAT.has(kind) || !detail) return undefined
  const titled = chats.filter(({ title }) => title === detail)
  return chats.find(({ id }) => id === detail) ?? (titled.length === 1 ? titled[0] : undefined)
}

const TASKS = ['list_tasks', 'start_task', 'read_task', 'message_task', 'stop_task', 'archive_task', 'show_task_pictures']
type Known = { chat: string; references: TaskReference[]; /** The chat it is about. */ about?: Chat; nameOf?(id: string): string | undefined }

/** What a row in the chat says: the program or the chat an action went to, and which one exactly. */
export function describeDeed(deed: Deed, { chat, references, about, nameOf }: Known) {
  const task = taskOf(deed, chat, references)
  const { kind, detail } = deed
  const number = TASKS.includes(kind) ? /^#\d{1,9}(?=$|: )/.exec(detail)?.[0] : undefined
  const plain = number ?? plainDetail(deed, nameOf)
  return {
    task,
    program: TASKS.includes(kind) ? task?.kind ?? references.at(-1)?.kind ?? '' : undefined,
    subject: task ? `#${task.number} ${task.title}` : about ? (about.main ? '' : about.title) : ON_CHAT.has(kind) && kind !== 'set_chat_title' && MACHINE_ID.test(plain) ? '' : plain,
    leads: ['done', 'working'].includes(deed.state) && Boolean(task || (about && about.id !== chat)),
  }
}

/** Rows shown while the older ones are folded. A way to a thread is never folded. */
export function unfolded(deeds: Deed[]) {
  const others = deeds.filter(({ thread }) => !thread)
  const folded = new Set(others.slice(0, foldAt(others)))
  return { shown: deeds.filter((deed) => !folded.has(deed)), text: folded.size > 0 ? foldText(others) : undefined }
}

export function foldAt(deeds: Deed[]) {
  const going = deeds.findIndex(({ state }) => state === 'waiting' || state === 'working')
  const over = going < 0 ? deeds.length : going
  return over > (deeds.every(isNews) ? 4 : 1) ? over : 0
}

export function foldText(deeds: Deed[]) {
  const fold = foldAt(deeds)
  const missed = deeds.slice(0, fold).filter(({ state }) => state === 'failed' || state === 'refused').length
  return [
    t(fold === deeds.length ? 'Actions: {count}' : 'Earlier actions: {count}', { count: fold }),
    missed > 0 && t('not done: {count}', { count: missed }),
  ].filter(Boolean).join(' · ')
}

export function gather(messages: Message[], all = true) {
  const rows: Message[] = []
  for (const one of messages) {
    const message = one.deeds && !all ? { ...one, deeds: one.deeds.filter(isNews) } : one
    if (message.deeds?.length === 0) continue
    const last = rows.at(-1)
    if (message.deeds && last?.deeds) rows[rows.length - 1] = { ...last, deeds: [...last.deeds, ...message.deeds] }
    else rows.push(message)
  }
  return rows
}
