import { useMemo } from 'react'
import { EDITOR } from '../../core/flow.js'
import type { IconName } from '../design/icons.ts'
import { t } from '../i18n/index.ts'
import type { AdapterTask, Chat, Deed, FlowJob, FlowRun, Message, TaskReference, Turn, Workflow } from '../types.ts'
import { backgroundOf, isNotice, noticeTask, type BackgroundTask } from './background.ts'
import { splitMentions, taskStates } from './taskReferences.ts'

type State = BackgroundTask['state'] | 'ended'
type StateIcon = NonNullable<BackgroundTask['icon']> | 'cancelled' | 'info'
export type ChatTask = {
  id: string
  workflow?: string
  name: string
  kind?: string
  program?: string
  project?: string
  model?: string
  state: State
  icon?: StateIcon
  progress: string
  going: boolean
  own: boolean
}
export type Focus = { chat: string; id: string; from?: string }
type Shared = { workflows: Workflow[]; runs: FlowRun[]; jobs: FlowJob[]; turns: Record<string, Turn>; tasks: AdapterTask[]; references: TaskReference[] }
type Known = { chat: string } & Pick<Shared, 'references' | 'workflows'>
type Trace = { messages: Set<string>; last: number; notice?: string }

export const taskId = (number: number) => `task-${number}`
export const flowId = (workflow: string) => `workflow-${workflow}`
export const idOf = ({ workflow, number }: Pick<BackgroundTask, 'workflow' | 'number'>) => (workflow ? flowId(workflow) : number ? taskId(number) : undefined)

const TASK_DEEDS = ['start_task', 'read_task', 'message_task', 'stop_task', 'archive_task']
const FLOW_DEEDS = ['workflow', 'create_workflow', 'request_workflow_edit', 'schedule_workflow']
const TOLD = /^(?:The task has started\. It is|The message was sent to) #(\d+) /
const NUMBERED = /^#?(\d{1,9})(?=$|: )/
const plain = (name: string) => name.normalize('NFC').toLowerCase().replace(/[\s_-]+/g, ' ').trim()
const afterColon = (text: string) => text.slice(text.indexOf(': ') + 2)

function titled(title: string, { chat, references }: Known) {
  const found = references.filter((one) => one.chats.includes(chat) && one.title === title)
  return found.length === 1 ? [taskId(found[0].number)] : []
}

function ofDeed({ kind, detail, result = '' }: Deed, known: Known) {
  if (TASK_DEEDS.includes(kind)) {
    const told = TOLD.exec(result)?.[1] ?? (kind === 'start_task' ? undefined : NUMBERED.exec(detail)?.[1])
    if (told) return [taskId(Number(told))]
    const exact = titled(kind === 'start_task' ? afterColon(detail) : detail, known)
    if (exact.length > 0 || kind !== 'message_task') return exact
    return known.references.filter(({ title, chats }) => chats.includes(known.chat) && detail.startsWith(`${title}: `)).map(({ number }) => taskId(number)).slice(0, 1)
  }
  if (!FLOW_DEEDS.includes(kind)) return []
  return known.workflows.filter(({ id, name }) => [id, name].some((one) => plain(detail) === plain(one) || (kind === 'request_workflow_edit' && detail.startsWith(`${one}: `)))).map(({ id }) => flowId(id))
}

/** The task in another program that an action was about. */
export function taskOf(deed: Deed, chat: string, references: TaskReference[]) {
  if (!TASK_DEEDS.includes(deed.kind)) return undefined
  const [id] = ofDeed(deed, { chat, references, workflows: [] })
  return id ? references.find(({ number }) => taskId(number) === id) : undefined
}

function ofNotice(message: Message, known: Known) {
  if (message.by === EDITOR) return known.workflows.filter(({ name }) => name === afterColon(message.text)).map(({ id }) => flowId(id))
  const task = noticeTask(message, known.references)
  return task ? [taskId(task.number)] : titled(afterColon(message.text), known)
}

function ofMessage({ text, team = [], deeds = [] }: Message, known: Known) {
  const said = [text, ...team.flatMap(({ task, text = '' }) => [task, text])].filter((one) => one.includes('#'))
  const mentioned = said.flatMap((one) => splitMentions(one, known)).flatMap(({ number }) => (number ? [taskId(number)] : []))
  return [...mentioned, ...deeds.flatMap((deed) => ofDeed(deed, known))]
}

export function traceTasks(messages: Message[], known: Known) {
  const found = new Map<string, Trace>()
  const add = (id: string, from: number, to: number, notice?: string) => {
    const one = found.get(id) ?? { messages: new Set(), last: -1 }
    for (let at = from; at < to; at++) one.messages.add(messages[at].id)
    found.set(id, { ...one, last: to - 1, ...(notice && { notice }) })
  }
  for (let start = 0, end; start < messages.length; start = end) {
    end = start + 1
    while (end < messages.length && messages[end].role !== 'user') end++
    const first = messages[start]
    const told = isNotice(first)
    if (told) for (const id of ofNotice(first, known)) add(id, start, end, first.text)
    const mentioned = new Set<string>()
    for (let at = told ? start + 1 : start; at < end; at++) {
      for (const id of ofMessage(messages[at], known)) {
        if (told) add(id, at, at + 1)
        else mentioned.add(id)
      }
    }
    for (const id of mentioned) add(id, start, end)
  }
  return found
}

const states = {
  idle: { icon: 'info', state: 'ended' },
  unknown: { icon: 'info', state: 'ended' },
  working: { state: 'working' },
  waiting: { icon: 'question', state: 'asking' },
  done: { icon: 'check', state: 'done' },
  failed: { icon: 'warning', state: 'failed' },
  stopped: { icon: 'cancelled', state: 'ended' },
  archived: { icon: 'info', state: 'ended' },
} as const satisfies Record<TaskReference['state'], { icon?: IconName; state: State }>

function flowState(notice?: string): Pick<ChatTask, 'state' | 'icon' | 'progress'> {
  if (!notice) return { state: 'ended', icon: 'info', progress: '' }
  return / did not finish: /.test(notice) ? { ...states.failed, progress: t('Did not work') } : { ...states.done, progress: t('Done') }
}

export function tasksOf({ workflows, runs, jobs, turns, tasks, references }: Shared, chat: string, trace: Map<string, Trace>): ChatTask[] {
  const live = new Map(backgroundOf(workflows, runs, turns, tasks, chat, jobs).map((one) => [idOf(one), one]))
  const liveOf = (id: string) => {
    const one = live.get(id)
    return one && { state: one.state, icon: one.icon ?? (one.state === 'asking' ? 'question' as const : one.state === 'waiting' ? 'clock' as const : undefined), progress: one.progress, going: true }
  }
  const handed = [...references].reverse().map(({ number, title, chats, state, kind, program, project, model }): ChatTask => {
    const id = taskId(number)
    const known = states[state] ?? states.unknown
    return {
      id, name: `#${number} ${title}`, kind, program, project, model: model?.slice(model.indexOf('/') + 1), own: chats.includes(chat),
      ...(liveOf(id) ?? { ...known, progress: t(taskStates[state] ?? 'State unknown'), going: ['working', 'asking'].includes(known.state) }),
    }
  })
  const flows = workflows.filter(({ id }) => trace.has(flowId(id)) || live.has(flowId(id))).map(({ id: workflow, name }): ChatTask => {
    const id = flowId(workflow)
    return { id, workflow, name, own: true, ...(liveOf(id) ?? { ...flowState(trace.get(id)?.notice), going: false }) }
  })
  const lastOf = ({ id }: ChatTask) => trace.get(id)?.last ?? -1
  return [...handed, ...flows].sort((a, b) => Number(b.going) - Number(a.going) || lastOf(b) - lastOf(a))
}

const NOTHING = { list: [], messages: undefined, focused: undefined }

export function useChatTasks(shared: Shared, chat: Chat | null, turn: Turn | undefined, focus: string | undefined, shown: boolean): { list: ChatTask[]; focused?: ChatTask; messages?: Set<string> } {
  const { workflows, runs, jobs, turns, tasks, references } = shared
  const on = Boolean(chat && (focus || shown))
  const messages = chat?.messages
  const tail = turn?.tail
  const id = chat?.id ?? ''
  const trace = useMemo(() => (on && messages ? traceTasks([...messages, ...(tail ?? [])], { chat: id, references, workflows }) : undefined), [on, id, messages, tail, references, workflows])
  if (!trace) return NOTHING
  const all = tasksOf({ workflows, runs, jobs, turns, tasks, references }, id, trace)
  const focused = focus ? all.find((one) => one.id === focus) : undefined
  return { list: all.filter(({ own }) => own), focused, messages: focused && (trace.get(focused.id)?.messages ?? new Set()) }
}
