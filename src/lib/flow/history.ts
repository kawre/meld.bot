import type { FlowOp, Workflow } from '../../types.ts'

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

/** What turns one workflow into another. The board follows the code, so with other files its steps are left to the server. */
export function difference(from: Workflow, to: Workflow): FlowOp[] {
  const ops: FlowOp[] = from.name === to.name ? [] : [{ op: 'rename', name: to.name }]
  const paths = [...new Set([...Object.keys(from.files), ...Object.keys(to.files)])].filter((path) => from.files[path] !== to.files[path])
  if (paths.length > 0) return [...ops, ...paths.map((path): FlowOp => ({ op: 'write', path, text: to.files[path] ?? null }))]
  for (const { id, x, y } of to.steps) {
    const now = from.steps.find((step) => step.id === id)
    if (now && (now.x !== x || now.y !== y)) ops.push({ op: 'move', id, x, y })
  }
  return ops
}
