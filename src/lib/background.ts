import type { FlowRun, Workflow } from '../types.ts'
import { progress } from './schedules.ts'

export type BackgroundTask = { id: string; workflow: string; name: string; step?: string; progress: string; asking: boolean }

export function backgroundOf(workflows: Workflow[], runs: FlowRun[]): BackgroundTask[] {
  return runs.filter(({ state }) => state === 'working').flatMap((run) => {
    const workflow = workflows.find(({ id }) => id === run.workflow)
    if (!workflow) return []
    const at = (state: string) => workflow.steps.find(({ id }) => run.steps[id]?.state === state)
    const asking = at('asking')
    return [{ id: run.id, workflow: workflow.id, name: workflow.name, step: (asking ?? at('working'))?.title, progress: progress(run), asking: Boolean(asking) }]
  })
}
