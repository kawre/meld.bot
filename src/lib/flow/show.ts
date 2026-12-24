import { applyOp } from '../../../core/flow.js'
import type { FlowEdit, FlowOp, Workflow } from '../../types.ts'

/**
 * The board as it is on the screen. The real one, `truth`, may be ahead: what agents did waits in `queue`
 * until their cursor gets to it. As soon as nothing waits, the screen shows the real one again.
 */
export type Show = {
  board: Workflow
  truth: Workflow
  queue: FlowEdit[]
  /** The newest edit already taken into account. */
  seen: number
  edits?: FlowEdit[]
}

export const USER = 'user'
/** From this many moves in a row on, all the steps go together. */
const TOGETHER = 3

export const begin = (truth: Workflow, edits?: FlowEdit[]): Show => ({ board: truth, truth, queue: [], seen: edits?.at(-1)?.rev ?? truth.rev, edits })

const attempt = (board: Workflow, op: FlowOp) => {
  try {
    return applyOp(board, op)
  } catch {
    // It no longer fits, e.g. the user has just removed the step. The real board knows better.
    return board
  }
}
/** Nothing waits any more, so what is real shows. */
const settled = (show: Show): Show => (show.queue.length > 0 ? show : { ...show, board: show.truth })

/** Shows the real board at once. */
export const settle = (show: Show): Show => ({ ...show, board: show.truth, queue: [] })

const touches = (id: string) => ({ op }: FlowEdit) => op.op === 'move' && op.id === id
/** The user has taken this step, so nobody else moves it now. */
export const grab = (show: Show, id: string): Show =>
  show.queue.some(touches(id)) ? settled({ ...show, queue: show.queue.filter((edit) => !touches(id)(edit)) }) : show

/** Puts a change of the user on the board, ahead of everything that waits. */
export function own(show: Show, ops: FlowOp[]): Show {
  if (show.queue.length === 0) return show
  const moved = ops.reduce((now, op) => (op.op === 'move' ? grab(now, op.id) : now), show)
  return settled({ ...moved, board: ops.reduce(attempt, moved.board) })
}

/** The user's change from this or another device, with the values it has led to by now. */
function current(op: FlowOp, truth: Workflow): FlowOp {
  const step = (op.op === 'move' || op.op === 'change') && truth.steps.find(({ id }) => id === op.id)
  if (!step) return op
  if (op.op === 'move') return { op: 'move', id: step.id, x: step.x, y: step.y }
  const { title, text, kind, agent } = step
  return { op: 'change', id: step.id, change: { title, text, kind, ...(agent && { agent }) } }
}

/** News from the mirror. `still` shows them without playing. */
export function arrive(show: Show, truth: Workflow, edits: FlowEdit[] | undefined, still = false): Show {
  const fresh = (edits ?? []).filter(({ rev }) => rev > show.seen)
  // With no edits at all, e.g. after connecting again, only the version of the board says where we are.
  const seen = fresh.at(-1)?.rev ?? (edits?.length ? show.seen : Math.max(show.seen, truth.rev))
  const next = { ...show, truth, edits, seen }
  const missed = fresh.length > 0 && fresh[0].rev !== show.seen + 1
  if (still || missed) return settle(next)
  return settled(fresh.reduce<Show>((now, edit) => (edit.by === USER ? own(now, [current(edit.op, truth)]) : { ...now, queue: [...now.queue, edit] }), next))
}

/** What the cursor does next: usually one edit, and many moves at once. */
export function upcoming({ queue }: Show): FlowEdit[] {
  const [first] = queue
  if (first?.op.op !== 'move') return queue.slice(0, 1)
  const end = queue.findIndex(({ op, by }) => op.op !== 'move' || by !== first.by)
  const moves = queue.slice(0, end < 0 ? undefined : end)
  return moves.length >= TOGETHER ? moves : [first]
}

/** These edits have been played. Some may have left the queue in the meantime. */
export function played(show: Show, edits: FlowEdit[]): Show {
  const done = show.queue.filter((edit) => edits.includes(edit))
  if (done.length === 0) return show
  return settled({ ...show, board: done.reduce((board, { op }) => attempt(board, op), show.board), queue: show.queue.filter((edit) => !edits.includes(edit)) })
}
