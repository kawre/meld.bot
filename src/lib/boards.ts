import { applyOps, latestRuns, newRun, newWorkflow } from '../../core/flow.js'
import type { FlowEdit, FlowOp, FlowRun, HubEvent, Schedule, Workflow } from '../types.ts'
import type { ApiError } from './api.ts'
import type { Timing } from './schedules.ts'

/** So many of the latest single changes of each board are kept, only for showing them one by one. */
const TAIL = 200
/** How long a device waits for the newer board after it was told that someone was faster. */
const PATIENCE = 5000

type Command = <T = object>(name: string, body: object) => Promise<T>
type State = { workflows: Workflow[]; runs: FlowRun[]; edits: Record<string, FlowEdit[]>; schedules: Schedule[] }

const put = <T extends { id: string }>(all: T[], next: T) => (all.some(({ id }) => id === next.id) ? all.map((one) => (one.id === next.id ? next : one)) : [...all, next])

/**
 * Workflows and their runs on one device: the server's state with the changes made here on top, until the server confirms them.
 * What the server does not accept disappears again.
 */
export function createBoards(command: Command, onChange: () => void) {
  let state: State = { workflows: [], runs: [], edits: {}, schedules: [] }
  /** Made or removed here and not confirmed yet; null is a removed one. */
  const drafts = new Map<string, Workflow | null>()
  const runDrafts = new Map<string, FlowRun>()
  /** Changes of boards not accepted yet, in the order they were made. */
  const waiting = new Map<string, FlowOp[][]>()
  /** One request at a time for each board, so that they arrive in order. */
  const queues = new Map<string, Promise<unknown>>()
  /** News about a board whose change is on its way: with it, that change would show twice. */
  const held = new Map<string, HubEvent[]>()
  const watchers = new Set<() => void>()
  let shown = state

  function refresh() {
    const all = new Map(state.workflows.map((workflow) => [workflow.id, workflow]))
    for (const [id, draft] of drafts) {
      if (!draft) all.delete(id)
      else if (!all.has(id)) all.set(id, draft)
    }
    for (const [id, batches] of waiting) {
      for (const ops of batches) {
        const workflow = all.get(id)
        // It may not fit any more what someone else has changed; the server will say so.
        if (workflow) all.set(id, attempt(workflow, ops) ?? workflow)
      }
    }
    const runs = [...runDrafts.values()].reduce(put, state.runs).filter(({ workflow }) => all.has(workflow))
    shown = { workflows: [...all.values()], runs: latestRuns(runs), edits: state.edits, schedules: state.schedules.filter(({ id }) => all.has(id)) }
    for (const watcher of [...watchers]) watcher()
  }
  function changed() {
    refresh()
    onChange()
  }

  function take({ workflows = [], removedWorkflows = [], runs = [], edits = {}, schedules = state.schedules }: HubEvent) {
    const next = { ...state, schedules, edits: { ...state.edits } }
    for (const workflow of workflows) {
      // An answer to a command may have brought a newer one already.
      const known = next.workflows.find(({ id }) => id === workflow.id)
      if (!known || known.rev <= workflow.rev) next.workflows = put(next.workflows, workflow)
      if (drafts.get(workflow.id)) drafts.delete(workflow.id)
    }
    for (const run of runs) {
      next.runs = put(next.runs, run)
      runDrafts.delete(run.id)
    }
    next.runs = latestRuns(next.runs).filter(({ workflow }) => !removedWorkflows.includes(workflow))
    for (const [id, more] of Object.entries(edits)) next.edits[id] = [...(next.edits[id] ?? []), ...more].slice(-TAIL)
    next.workflows = next.workflows.filter(({ id }) => !removedWorkflows.includes(id))
    for (const id of removedWorkflows) {
      delete next.edits[id]
      drafts.delete(id)
    }
    state = next
  }
  /** Everything about one board from what was held back. */
  function release(id: string) {
    const events = held.get(id) ?? []
    held.delete(id)
    events.forEach(take)
  }

  const known = (id: string) => state.workflows.find((workflow) => workflow.id === id)
  const inOrder = <T>(id: string, work: () => Promise<T>) => {
    const last = (queues.get(id) ?? Promise.resolve()).catch(() => {}).then(work)
    queues.set(id, last)
    return last
  }
  const newer = (id: string, rev: number) => new Promise<void>((resolve) => {
    const finish = () => {
      clearTimeout(timer)
      watchers.delete(look)
      resolve()
    }
    const look = () => (known(id)?.rev ?? Infinity) > rev && finish()
    const timer = setTimeout(finish, PATIENCE)
    watchers.add(look)
    look()
  })

  /** The change is a part of the board now, or was not accepted. */
  function drop(id: string, ops: FlowOp[]) {
    const rest = (waiting.get(id) ?? []).filter((one) => one !== ops)
    if (rest.length > 0) waiting.set(id, rest)
    else waiting.delete(id)
    release(id)
  }

  /** Sends one change. When someone was faster, it is made again on the newer board, if it still fits there. */
  async function send(id: string, ops: FlowOp[]) {
    for (let left = 5; ; left--) {
      const workflow = known(id)
      if (workflow) applyOps(workflow, ops)
      held.set(id, [])
      try {
        const answer = await command<{ workflow: Workflow }>('workflow-edit', { id, rev: workflow?.rev ?? 0, ops })
        take({ seq: 0, workflows: [answer.workflow] })
        return drop(id, ops)
      } catch (error) {
        release(id)
        if ((error as ApiError).code !== 'conflict' || left === 0) throw error
        changed()
        await newer(id, workflow?.rev ?? 0)
      }
    }
  }

  async function draftRun(run: FlowRun | undefined, name: string, body: object) {
    if (run) runDrafts.set(run.id, run)
    changed()
    const forget = () => {
      if (!run || runDrafts.get(run.id) !== run) return
      runDrafts.delete(run.id)
      changed()
    }
    try {
      await command(name, body)
      // News from the server replaces it; without any, e.g. after stopping what has just ended, the server's state counts.
      setTimeout(forget, PATIENCE)
    } catch (error) {
      forget()
      throw error
    }
  }

  return {
    read: () => shown,
    /** Takes what the server says; the caller tells the screen. The first event after connecting has everything. */
    apply(event: HubEvent) {
      if (event.store) {
        state = { workflows: event.workflows ?? [], runs: event.runs ?? [], edits: {}, schedules: event.schedules ?? [] }
        drafts.clear()
        runDrafts.clear()
        for (const id of held.keys()) held.set(id, [])
      } else {
        const { workflows = [], runs = [], edits = {}, removedWorkflows = [], schedules } = event
        if (!schedules && [workflows, runs, removedWorkflows].every(({ length }) => length === 0)) return
        const busy = (id: string) => held.has(id)
        for (const [id, events] of held) {
          const own = { seq: 0, workflows: workflows.filter((one) => one.id === id), ...(edits[id] && { edits: { [id]: edits[id] } }) }
          if (own.workflows.length > 0) events.push(own)
        }
        take({ seq: 0, runs, removedWorkflows, schedules, workflows: workflows.filter(({ id }) => !busy(id)), edits: Object.fromEntries(Object.entries(edits).filter(([id]) => !busy(id))) })
      }
      refresh()
    },
    /** Shows the new board right away; its chat takes messages once this resolves. */
    async create(id: string, name: string) {
      drafts.set(id, newWorkflow({ id, name, now: Date.now() }))
      changed()
      await inOrder(id, async () => {
        try {
          const { workflow } = await command<{ workflow: Workflow }>('workflow-create', { id, name })
          take({ seq: 0, workflows: [workflow] })
        } catch (error) {
          drafts.delete(id)
          throw error
        } finally {
          changed()
        }
      })
    },
    /** Shows the change right away. Throws at once when it is not allowed, and later when the server does not accept it. */
    async edit(id: string, ops: FlowOp[]) {
      const workflow = shown.workflows.find((one) => one.id === id)
      if (workflow) applyOps(workflow, ops)
      waiting.set(id, [...(waiting.get(id) ?? []), ops])
      changed()
      await inOrder(id, async () => {
        try {
          await send(id, ops)
        } finally {
          drop(id, ops)
          changed()
        }
      })
    },
    async write(id: string, files: Record<string, string | null>, before: Record<string, string | null>) {
      await inOrder(id, async () => {
        const { workflow } = await command<{ workflow: Workflow }>('workflow-write', { id, files, before })
        take({ seq: 0, workflows: [workflow] })
        changed()
      })
    },
    async retry(run: string) {
      await command('workflow-retry', { run })
    },
    async remove(id: string) {
      drafts.set(id, null)
      changed()
      await inOrder(id, async () => {
        try {
          await command('workflow-remove', { id })
          take({ seq: 0, removedWorkflows: [id] })
        } catch (error) {
          drafts.delete(id)
          throw error
        } finally {
          changed()
        }
      })
    },
    /** Starts a run under an id made here. The changes made before it arrive first. */
    async run(id: string, run: string, input: string) {
      await queues.get(id)?.catch(() => {})
      const workflow = known(id)
      await draftRun(workflow && newRun(workflow, { run, input, now: Date.now(), by: 'user' }), 'workflow-run', { id, run, input })
    },
    async saveSchedule(id: string, timing: Timing) {
      await queues.get(id)?.catch(() => {})
      await command('schedule-save', { kind: 'workflow', id, ...timing })
    },
    async removeSchedule(id: string) {
      await command('schedule-remove', { kind: 'workflow', id })
    },
    async stop(run: string) {
      const now = shown.runs.find(({ id }) => id === run)
      await draftRun(now && { ...now, state: 'stopped' }, 'workflow-stop', { run })
    },
    async answer(run: string, step: string, text: string) {
      const now = shown.runs.find(({ id }) => id === run)
      await draftRun(now && { ...now, steps: { ...now.steps, [step]: { state: 'done', text } } }, 'workflow-answer', { run, step, text })
    },
  }
}

const attempt = (workflow: Workflow, ops: FlowOp[]) => {
  try {
    return applyOps(workflow, ops)
  } catch {
    return undefined
  }
}
