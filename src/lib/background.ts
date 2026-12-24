import { NEWS } from '../../core/background.js'
import { EDITOR } from '../../core/flow.js'
import { t } from '../i18n/index.ts'
import type { AdapterTask, FlowRun, Message, Turn, Workflow } from '../types.ts'
import { statusOf } from './activity.ts'
import { inLine, progress } from './schedules.ts'

export type BackgroundTask = { id: string; workflow?: string; name: string; step?: string; progress: string; asking: boolean }

export const isNotice = ({ role, by }: Message) => role === 'user' && (by === EDITOR || by === NEWS)

export const noticeIcon = ({ by }: Message) => (by === EDITOR ? 'workflow' : 'info')

export function backgroundOf(workflows: Workflow[], runs: FlowRun[], turns: Record<string, Turn>, tasks: AdapterTask[] = [], chat?: string): BackgroundTask[] {
  const handed = tasks.filter((task) => task.chat === chat).map(({ id, number, title, program, waiting }) =>
    ({ id, name: number ? `#${number} ${title}` : title, step: program, progress: waiting ? t('Waits for you') : t('Working'), asking: waiting }))
  const building = workflows.flatMap(({ id, name, chat }) => {
    const turn = turns[chat]
    return turn ? [{ id: chat, workflow: id, name, step: statusOf(turn, EDITOR, (who) => who ?? ''), progress: t('Being built'), asking: false }] : []
  })
  const running = runs.filter(({ state, by, workflow }) => state === 'working' && !(by === EDITOR && building.some((one) => one.workflow === workflow))).flatMap((run) => {
    const workflow = workflows.find(({ id }) => id === run.workflow)
    if (!workflow) return []
    const at = (state: string) => workflow.steps.find(({ id }) => run.steps[id]?.state === state)
    const asking = at('asking')
    return [{ id: run.id, workflow: workflow.id, name: workflow.name, step: (asking ?? at('working'))?.title, progress: inLine(run) ? t('Waits in line') : progress(run), asking: Boolean(asking) }]
  })
  return [...handed, ...building, ...running]
}
