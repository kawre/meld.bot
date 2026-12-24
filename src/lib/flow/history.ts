import { applyOp } from '../../../core/flow.js'
import type { FlowLink, FlowOp, Workflow } from '../../types.ts'

/** Boards to go back to. `key` says what the newest entry belongs to: everything one agent does in one reply is undone together. */
export type History = { past: Workflow[]; future: Workflow[]; key?: string }
export const noHistory: History = { past: [], future: [] }
const MOST = 60

export function record(history: History, before: Workflow, key?: string): History {
  if (key !== undefined && key === history.key) return { ...history, future: [] }
  return { past: [...history.past, before].slice(-MOST), future: [], key }
}

type Step = { history: History; ops: FlowOp[] } | null
/** Undo and redo: what to do to the board as it is now. Entries that would change nothing are skipped. */
export const undo = (history: History, now: Workflow): Step => {
  const past = [...history.past]
  for (let target = past.pop(); target; target = past.pop()) {
    const ops = difference(now, target)
    if (ops.length > 0) return { history: { past, future: [...history.future, now] }, ops }
  }
  return null
}
export const redo = (history: History, now: Workflow): Step => {
  const future = [...history.future]
  for (let target = future.pop(); target; target = future.pop()) {
    const ops = difference(now, target)
    if (ops.length > 0) return { history: { past: [...history.past, now], future }, ops }
  }
  return null
}

const same = (a: FlowLink, b: FlowLink) => a.from === b.from && a.to === b.to && a.when === b.when
const cut = ({ from, to, when }: FlowLink): FlowOp => ({ op: 'unlink', from, to, ...(when && { when }) })

/** The operations that turn one board into another. */
export function difference(from: Workflow, to: Workflow): FlowOp[] {
  const ops: FlowOp[] = []
  let now = from
  const put = (op: FlowOp) => {
    now = applyOp(now, op)
    ops.push(op)
  }
  const unlink = () => now.links.filter((link) => !to.links.some((one) => same(one, link))).forEach((link) => put(cut(link)))
  if (from.name !== to.name) put({ op: 'rename', name: to.name })
  // Links go first, because a step may not change its kind with too many of them.
  unlink()
  for (const { id } of from.steps) if (!to.steps.some((step) => step.id === id)) put({ op: 'remove', id })
  for (const step of to.steps) {
    const before = now.steps.find(({ id }) => id === step.id)
    if (!before) {
      put({ op: 'add', step })
      continue
    }
    const { id, x, y, title, text, agent, kind } = step
    if (before.title !== title || before.text !== text || before.agent !== agent || before.kind !== kind) {
      put({ op: 'change', id, change: { ...(before.kind !== kind && { kind }), title, text, ...(agent && { agent }) } })
    }
    if (before.x !== x || before.y !== y) put({ op: 'move', id, x, y })
  }
  unlink()
  for (const link of to.links) if (!now.links.some((one) => same(one, link))) put({ op: 'link', link })
  return ops
}
