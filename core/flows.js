// The workflows of the server: what is saved, what changes and what runs. The rules of a board are in flow.js, one run in flow-run.js.
import { applyOp, latestRuns, LIMITS, newRun, newWorkflow, problems } from './flow.js'
import { canResume, interrupted, startFlowRun } from './flow-run.js'
import { ChatError } from './ports.js'

export const MAX_WORKFLOWS = 100
export const MAX_OPS = 200
/** Questions to agents open at the same time in all runs together, so that one run does not use up an account at once. */
const PARALLEL = 4
const ID = /^[\w-]{1,64}$/
const LEAD = 'meldbot'
const invalid = (message = 'Invalid data.') => new ChatError('invalid', message)
const gone = () => new ChatError('not-found', 'This workflow no longer exists.')
const docOf = (id) => `runs:${id}`
const readInput = (input) => {
  if (typeof input !== 'string') throw invalid()
  if (input.length > LIMITS.input) throw invalid('This text can have at most 20000 characters.')
}

/** Lets only so many through at once, in the order they came. */
export function createQueue(limit) {
  const waiting = []
  let open = 0
  const next = () => {
    if (open >= limit || waiting.length === 0) return
    open++
    waiting.shift()()
  }
  /** @type {<T>(work: () => Promise<T>, signal: AbortSignal) => Promise<T>} */
  return async (work, signal) => {
    await new Promise((resolve, reject) => {
      const enter = () => {
        signal.removeEventListener('abort', leave)
        resolve()
      }
      const leave = () => {
        waiting.splice(waiting.indexOf(enter), 1)
        reject(new Error('aborted'))
      }
      if (signal.aborted) return reject(new Error('aborted'))
      signal.addEventListener('abort', leave, { once: true })
      waiting.push(enter)
      next()
    })
    try {
      return await work()
    } finally {
      open--
      next()
    }
  }
}

/**
 * @typedef {import('../src/types.ts').Workflow} Workflow
 * @typedef {import('../src/types.ts').FlowRun} FlowRun
 * @param {object} ports
 * @param {import('./ports.js').Store} ports.store
 * @param {() => ReturnType<import('./chat.js').createChat>} ports.chat asked for late, because the chat needs the tools for workflows first
 * @param {(request: {command: string, input: string, env: Record<string, string>}, signal: AbortSignal) => Promise<{text: string}>} [ports.runScript]
 * @param {Partial<typeof import('./flow-run.js').RUN_LIMITS>} [ports.limits]
 */
export function createFlows({ store, chat, runScript, limits, newId = () => crypto.randomUUID(), now = Date.now }) {
  /** @type {Map<string, Workflow>} */
  const all = new Map((store.readDoc('workflows') ?? []).map((workflow) => [workflow.id, workflow]))
  /** @type {Map<string, FlowRun[]>} */
  const runs = new Map()
  /** @type {Map<string, {plan: Workflow, runner: ReturnType<typeof startFlowRun>}>} */
  const active = new Map()
  const queue = createQueue(PARALLEL)
  const watchers = new Set()
  let onChange = () => {}
  let closed = false

  /** What devices do not have yet. */
  let news = fresh()
  function fresh() {
    return { workflows: new Set(), runs: new Set(), edits: {} }
  }

  function save(workflow, id = workflow.id) {
    const next = new Map(all)
    if (workflow) next.set(id, workflow)
    else next.delete(id)
    store.writeDoc('workflows', [...next.values()])
    if (workflow) all.set(id, workflow)
    else all.delete(id)
    news.workflows.add(id)
    onChange()
  }
  function get(id) {
    const workflow = all.get(id)
    if (!workflow) throw gone()
    return workflow
  }

  /** Keeps a run in memory and in the database, together with the plan as long as it goes on. */
  function keep(run) {
    const { workflow: id } = run
    const others = (runs.get(id) ?? []).filter((one) => one.id !== run.id)
    runs.set(id, latestRuns([...others, run]))
    const plans = Object.fromEntries(runs.get(id).filter(({ state }) => state === 'working').map((one) => [one.id, active.get(one.id)?.plan]))
    store.writeDoc(docOf(id), { runs: runs.get(id), plans })
  }
  function changed(run) {
    if (closed) return
    // An agent may have been given a token, and its results are shown and saved.
    const shown = chat().hide(run)
    try {
      keep(shown)
    } catch (error) {
      // E.g. the disk is full: the run goes on, and is saved with the next change.
      console.error(error)
    }
    if (run.state !== 'working') active.delete(run.id)
    news.runs.add(run.id)
    onChange()
    for (const watcher of [...watchers]) watcher(shown)
  }

  async function ask(plan, run, step, question, signal) {
    const { agent = LEAD } = step
    // Otherwise the lead would quietly take over its work.
    if (!chat().agents().includes(agent)) throw new ChatError('not-found', 'This agent no longer exists. Choose another one.')
    const reply = await chat().reply({ messages: [{ role: 'user', text: question }], agent, task: { id: `${run}-${step.id}`, chat: plan.chat } }, signal)
    let text = ''
    let pictures = false
    for await (const part of reply) {
      if (typeof part === 'string') text += part
      else if (part.picture) pictures = true
      // What was said before a step was only a progress note.
      else text = ''
    }
    if (!text.trim()) throw new ChatError('model', 'The model returned no reply.')
    return { text: text.trim(), pictures }
  }
  function launch(plan, run) {
    const runner = startFlowRun({
      plan, run, queue, onChange: changed, newId, now, ...(limits && { limits }),
      ask: (step, question, signal) => ask(plan, run.id, step, question, signal),
      runScript: runScript && ((step, input, signal) => runScript({
        command: step.text,
        input,
        env: { WORKFLOW_NAME: plan.name, WORKFLOW_STEP: step.title, WORKFLOW_INPUT: run.input },
      }, signal)),
    })
    active.set(run.id, { plan, runner })
    return runner
  }

  for (const id of all.keys()) {
    const { runs: saved = [], plans = {} } = store.readDoc(docOf(id)) ?? {}
    const settled = saved.map((run) => (run.state !== 'working' || (canResume(run) && plans[run.id]) ? run : interrupted(run, now())))
    runs.set(id, settled)
    for (const run of settled) {
      if (run.state !== 'working') continue
      const runner = launch(plans[run.id], run)
      // The rest of the server is not there yet.
      queueMicrotask(runner.go)
    }
    if (settled.some((run, at) => run !== saved[at])) store.writeDoc(docOf(id), { runs: settled, plans })
  }

  const find = (id) => [...runs.values()].flat().find((run) => run.id === id)

  return {
    set onChange(listener) {
      onChange = listener
    },
    get list() {
      return [...all.values()]
    },
    get runs() {
      return [...runs.values()].flat()
    },
    get,
    /** Whether an agent is working in a run right now, not only the user being awaited. */
    get working() {
      return [...active.values()].some(({ runner }) => runner.working)
    },
    /** The differences since the last call, ready to be sent. */
    changes() {
      const { workflows, runs: moved, edits } = news
      news = fresh()
      const ids = [...workflows]
      const latest = [...moved].map(find).filter(Boolean)
      const removed = ids.filter((id) => !all.has(id))
      return {
        ...(ids.length > 0 && { workflows: ids.flatMap((id) => all.get(id) ?? []) }),
        ...(removed.length > 0 && { removedWorkflows: removed }),
        ...(latest.length > 0 && { runs: latest }),
        ...(Object.keys(edits).length > 0 && { edits }),
      }
    },

    /** A repeated request changes nothing. */
    create({ id, name }) {
      const known = all.get(id)
      if (known) return known
      const workflow = newWorkflow({ id, name, now: now() })
      if (all.size >= MAX_WORKFLOWS) throw new ChatError('limit', 'There can be at most 100 workflows. Remove some first.')
      save(workflow)
      return workflow
    },
    /**
     * All operations or none. `rev` is the version they were made for.
     * @param {{id: string, rev: number, ops: import('../src/types.ts').FlowOp[]}} change
     * @param {string} [by] 'user' or the agent's id
     */
    edit({ id, rev, ops }, by = 'user') {
      const workflow = get(id)
      if (!Array.isArray(ops) || ops.length === 0 || ops.length > MAX_OPS) throw invalid()
      if (rev !== workflow.rev) throw new ChatError('conflict', 'Someone has just changed this workflow. Try again.')
      let next = workflow
      const edits = ops.map((op) => {
        next = applyOp(next, op)
        return { rev: next.rev, by, op }
      })
      next = { ...next, updatedAt: now() }
      save(next)
      news.edits[id] = [...(news.edits[id] ?? []), ...edits]
      return next
    },
    remove({ id }) {
      if (!all.has(id)) return
      for (const { plan, runner } of [...active.values()]) if (plan.id === id) runner.stop()
      save(undefined, id)
      runs.delete(id)
      store.writeDoc(docOf(id), {})
      delete news.edits[id]
    },

    /** Only for the user: from the board, on a schedule they set, or by an agent they asked. A repeated request changes nothing. */
    start({ id, run, input = '' }, by = 'user') {
      const plan = get(id)
      if (!ID.test(run)) throw invalid()
      if (find(run)) return
      readInput(input)
      if (problems(plan, chat().status().agents).length > 0) throw invalid('This workflow cannot run yet. The board shows what is missing.')
      if ([...active.values()].some((one) => one.plan.id === id)) throw new ChatError('conflict', 'This workflow is already running.')
      const first = newRun(plan, { run, input: input.trim(), now: now(), by })
      const runner = launch(plan, first)
      try {
        keep(first)
      } catch (error) {
        active.delete(run)
        runs.set(id, runs.get(id).filter((one) => one.id !== run))
        throw error
      }
      runner.go()
    },
    get job() {
      return {
        has: (id) => all.has(id),
        check(id, input) {
          get(id)
          readInput(input)
        },
        run: ({ id, input, by }) => this.start({ id, run: newId(), input }, by),
      }
    },
    /** A repeated request changes nothing. */
    stop({ run }) {
      active.get(run)?.runner.stop()
    },
    answer({ run, step, text }) {
      if (typeof text !== 'string' || !text.trim()) throw invalid('Write an answer first.')
      if (text.length > LIMITS.input) throw invalid('This text can have at most 20000 characters.')
      if (!active.get(run)?.runner.answer(step, text.trim())) throw new ChatError('conflict', 'This question is no longer waiting for an answer.')
    },
    /** Waits until a run ends or only the user can move it. After `time` it gives back whatever there is. */
    wait(id, signal, time) {
      const stands = (run) => run.state !== 'working' || (Object.values(run.steps).some(({ state }) => state === 'asking') && !active.get(id)?.runner.working)
      return new Promise((resolve) => {
        const finish = () => {
          clearTimeout(timer)
          watchers.delete(watch)
          signal.removeEventListener('abort', finish)
          resolve(find(id))
        }
        const watch = (run) => run.id === id && stands(run) && finish()
        const timer = setTimeout(finish, time)
        timer.unref?.()
        watchers.add(watch)
        signal.addEventListener('abort', finish, { once: true })
        const run = find(id)
        if (!run || signal.aborted || stands(run)) finish()
      })
    },
    close() {
      closed = true
      for (const { runner } of active.values()) runner.close()
      active.clear()
    },
  }
}
