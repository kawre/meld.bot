import { applyOps, leads, place, tidy } from '../../core/flow.js'
import type { FlowLink, FlowOp, FlowRun, FlowStep, Workflow } from '../../src/types.ts'

export const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 9)
export const kinds = { start: 'Start', agent: 'Task', script: 'Script', ask: 'Question to you', check: 'Check', end: 'Result' } as const
export const states = { working: 'Working', asking: 'Waits for you', done: 'Done', failed: 'Did not work', stopped: 'Stopped', waiting: 'Waiting', skipped: 'Skipped' } as const
export const waiting = (run: FlowRun) => run.state === 'working' && Object.values(run.steps).some(s => s.state === 'asking')
export const destinations = (flow: Workflow, from: string) => flow.steps.filter(step => step.kind !== 'start' && !leads(flow.links, step.id, from))

/** Choosing another target for one check branch preserves the other, even when both point to the same step. */
export function toggleLink(flow: Workflow, link: FlowLink): FlowOp[] {
  const ops: FlowOp[] = []
  const prev = flow.links.find(l => l.from === link.from && l.when === link.when && (link.when || link.to === l.to))
  if (prev) ops.push({ op: 'unlink', ...prev })
  if (prev?.to !== link.to) ops.push({ op: 'link', link })
  return ops
}

/** Append to the selected step and place it in the same coordinates used by the desktop board. */
export function append(flow: Workflow, step: FlowStep, after: string, when?: FlowLink['when']): FlowOp[] {
  const add: FlowOp = { op: 'add', step: { ...step, ...place(flow, { id: step.id, after: [after] }) } }
  const ops = [add, ...toggleLink(flow, { from: after, to: step.id, when })]
  return [...ops, ...tidy(applyOps(flow, ops))]
}
