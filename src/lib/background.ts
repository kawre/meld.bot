import { NEWS } from '../../core/background.js'
import { EDITOR } from '../../core/flow.js'
import type { TaskStatus } from '../../core/task-status.js'
import type { IconName } from '../design/icons.ts'
import { fromServer, t, type Text } from '../i18n/index.ts'
import type { AdapterTask, FlowJob, FlowRun, Message, TaskReference, Turn, Workflow } from '../types.ts'
import { statusOf } from './activity.ts'
import { inLine, progress } from './schedules.ts'
import { THREAD } from './threads.ts'

type State = 'asking' | 'working' | 'waiting' | 'done' | 'failed'
export type BackgroundTask = { id: string; workflow?: string; number?: number; kind?: string; name: string; step?: string; progress: string; state: State; icon?: StatusIcon }

const statuses = {
  investigating: { icon: 'search', label: 'Investigating', state: 'working' },
  implementing: { icon: 'edit', label: 'Implementing', state: 'working' },
  testing: { icon: 'run', label: 'Testing', state: 'working' },
  waiting_ci: { icon: 'clock', label: 'Waiting for checks', state: 'waiting' },
  waiting_user: { icon: 'question', label: 'Waits for you', state: 'asking' },
  done: { icon: 'check', label: 'Done', state: 'done' },
  failed: { icon: 'warning', label: 'Did not work', state: 'failed' },
} as const satisfies Record<TaskStatus, { icon: IconName; label: string; state: State }>
type StatusIcon = typeof statuses[TaskStatus]['icon']

const notices: [string, TaskStatus][] = [['Task finished: ', 'done'], ['Task did not finish: ', 'failed'], ['Task has a question: ', 'waiting_user'], ['Task waits for you: ', 'waiting_user']]
export const isNotice = ({ role, by }: Message) => role === 'user' && (by === EDITOR || by === NEWS || by === THREAD)

/** An outcome from a thread carries only the title of the thread. */
export const noticeText = ({ by, text }: Pick<Message, 'by' | 'text'>) => (by === THREAD ? t('From the thread: {title}', { title: text }) : fromServer(text))

/** The workflow icon for the editor's news; otherwise how a task ended or waits, when the news says so. */
export const noticeIcon = ({ by, text }: Pick<Message, 'by' | 'text'>) => {
  if (by === EDITOR) return 'workflow'
  if (by === THREAD) return 'toMain'
  const status = notices.find(([start]) => text.startsWith(start))?.[1]
  return status ? statuses[status].icon : 'info'
}

export function noticeTask({ by, text }: Pick<Message, 'by' | 'text'>, references: TaskReference[]) {
  const number = by === NEWS && /^[^:#]+: #(\d+) /.exec(text)?.[1]
  return number ? references.find((one) => one.number === Number(number)) : undefined
}

export function backgroundOf(workflows: Workflow[], runs: FlowRun[], turns: Record<string, Turn>, tasks: AdapterTask[] = [], chat?: string, jobs: FlowJob[] = []): BackgroundTask[] {
  const own = jobs.filter((job) => job.chat === chat)
  const handed = tasks.filter((task) => task.chat === chat).map(({ id, number, title, program, kind, waiting, status }) => {
    const now = waiting ? 'waiting_user' : status
    const known = now && statuses[now]
    return { id, ...(number && { number }), ...(kind && { kind }), name: number ? `#${number} ${title}` : title, step: program, progress: known ? t(known.label) : t('Working'), state: known ? known.state : 'working' as const, ...(known && { icon: known.icon }) }
  })
  const building = workflows.filter(({ id }) => own.some(({ workflow, run }) => workflow === id && !run)).flatMap(({ id, name, chat }) => {
    const turn = turns[chat]
    return turn ? [{ id: chat, workflow: id, name, step: statusOf(turn, EDITOR, (who) => who ?? ''), progress: t('Being built'), state: 'working' as const }] : []
  })
  const running = runs.filter(({ id, state }) => state === 'working' && own.some(({ run }) => run === id)).flatMap((run) => {
    const workflow = workflows.find(({ id }) => id === run.workflow)
    if (!workflow) return []
    const at = (state: string) => workflow.steps.find(({ id }) => run.steps[id]?.state === state)
    const asking = at('asking')
    const queued = inLine(run)
    const now: State = asking ? 'asking' : queued ? 'waiting' : 'working'
    return [{ id: run.id, workflow: workflow.id, name: workflow.name, step: (asking ?? at('working'))?.title, progress: queued ? t('Waits in line') : progress(run), state: now }]
  })
  return [...handed, ...building, ...running]
}

const groups = [
  { state: 'asking', icon: 'question', label: 'Waits for you' },
  { state: 'working', label: 'In progress' },
  { state: 'waiting', icon: 'clock', label: 'Waiting' },
  { state: 'done', icon: 'check', label: 'Done' },
  { state: 'failed', icon: 'warning', label: 'Did not work' },
] as const satisfies { state: State; icon?: IconName; label: Text }[]

export const summaryOf = (all: Pick<BackgroundTask, 'state'>[]) => groups.flatMap((group) => {
  const count = all.filter(({ state }) => state === group.state).length
  return count ? [{ state: group.state, icon: 'icon' in group ? group.icon : undefined, text: `${t(group.label)}: ${count}` }] : []
})

/** Each program and workflows once, in the order they show; `name` is for screen readers. */
export const toolsOf = (all: BackgroundTask[]) => [...new Map(all.map(({ workflow, kind, step }) => {
  const name = workflow ? t('Workflow') : step ?? ''
  return [workflow ? 'workflow' : `${kind} ${name}`, { workflow, kind, name }] as const
}))].map(([id, tool]) => ({ id, ...tool }))
