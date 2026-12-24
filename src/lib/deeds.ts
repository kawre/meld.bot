import type { IconName } from '../design/icons.ts'
import type { Text } from '../i18n/index.ts'
import type { Deed, Message } from '../types.ts'

export const deedStates: Record<Deed['state'], Text> = {
  waiting: 'waiting for your approval',
  working: 'running',
  done: 'done',
  failed: 'failed',
  refused: 'refused',
}

const icons = {
  search: 'search', find_app_action: 'search',
  browser: 'browser', command: 'command',
  files: 'file', list_files: 'file', read_file: 'file', write_file: 'file', delete_file: 'file', show_image: 'file', make_image: 'file',
  skill: 'skill', save_skill: 'skill', remove_skill: 'skill',
  agent: 'agent', message_agent: 'agent', message_task: 'agent',
  token: 'token', reveal_token: 'token',
  app: 'connections', list_tasks: 'connections', start_task: 'connections', read_task: 'connections', stop_task: 'connections',
  title: 'rename', set_chat_title: 'rename',
} as const satisfies Record<string, IconName>

export const iconOf = ({ kind }: Pick<Deed, 'kind'>) =>
  Object.hasOwn(icons, kind) ? icons[kind as keyof typeof icons] : kind.includes('workflow') || ['try_step', 'read_run', 'clear_memory'].includes(kind) ? 'workflow' : 'tool'

const RECENT = 3

export function foldAt(deeds: Deed[]) {
  if (deeds.length <= RECENT + 1) return 0
  const going = deeds.findIndex(({ state }) => state === 'waiting' || state === 'working')
  return Math.min(deeds.length - RECENT, going < 0 ? deeds.length : going)
}

export function gather(messages: Message[]) {
  const rows: Message[] = []
  for (const message of messages) {
    const last = rows.at(-1)
    if (message.deeds && last?.deeds) rows[rows.length - 1] = { ...last, deeds: [...last.deeds, ...message.deeds] }
    else rows.push(message)
  }
  return rows
}
