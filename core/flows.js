// The workflows of the server: what is saved, what changes and what runs. The rules of a board are in flow.js, one run in flow-run.js.
import { applyOp, applyOps, EDITOR, latestRuns, LIMITS, newRun, newWorkflow, problems, putFile, redraw } from './flow.js'
import { toCode } from './flow-code.js'
import { askStep, readVerdict, resumed, retried, startFlowRun } from './flow-run.js'
import { ChatError } from './ports.js'

const TRIAL = 'trial'
const notesOf = (id) => `memory-${id}`
export const MAX_WORKFLOWS = 100
export const MAX_OPS = 200
/** Questions to agents open at the same time in all runs together, so that one run does not use up an account at once. */
const PARALLEL = 4
export const RUNNING = 3
export const MAX_LINE = 30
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
 * @param {ReturnType<import('../server/pipeline.js').createPipeline>} ports.pipeline reads and runs the code of workflows
 * @param {Partial<typeof import('./flow-run.js').RUN_LIMITS>} [ports.limits]
 */
export function createFlows({ store, chat, pipeline, limits, running = RUNNING, newId = () => crypto.randomUUID(), now = Date.now }) {
  /** @type {Map<string, Workflow>} */
  const all = new Map((store.readDoc('workflows') ?? []).map((workflow) => [workflow.id, workflow.files ? workflow : { ...workflow, files: toCode(workflow), old: true }]))
  const writing = new Map()
  let trusted = new Set(store.readDoc('trusted') ?? [])
  function trust(id, yes) {
    if (trusted.has(id) === yes) return
    trusted = new Set([...trusted].filter((one) => one !== id).concat(yes ? id : []))
    store.writeDoc('trusted', [...trusted])
  }
  /** @type {Map<string, FlowRun[]>} */
  const runs = new Map()
  /** @type {Map<string, {plan: Workflow, runner: ReturnType<typeof startFlowRun>}>} */
  const active = new Map()
  const queue = createQueue(PARALLEL)
  const questions = createQueue(PARALLEL)
  let asked = 0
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
    if (run.state === 'done') settle(run, active.get(run.id).plan)
    if (run.state !== 'working') active.delete(run.id)
    news.runs.add(run.id)
    onChange()
    queueMicrotask(pump)
    for (const watcher of [...watchers]) watcher(shown)
  }

  async function ask(plan, run, step, question, signal) {
    const { agent = LEAD } = step
    // Otherwise the lead would quietly take over its work.
    if (!chat().agents().includes(agent)) throw new ChatError('not-found', 'This agent no longer exists. Choose another one.')
    const did = []
    const reply = await chat().reply({ messages: [{ role: 'user', text: question }], agent, task: { id: `${run}-${step.id}-${++asked}`, run, chat: plan.chat } }, signal, { action: ({ kind, detail, state }) => kind && state !== 'done' && did.push([kind, detail].filter(Boolean).join(': ')) })
    let text = ''
    let pictures = false
    for await (const part of reply) {
      if (typeof part === 'string') text += part
      else if (part.picture) pictures = true
      // What was said before a step was only a progress note.
      else text = ''
    }
    const log = did.join('\n').slice(-4000)
    if (!text.trim()) throw Object.assign(new ChatError('model', 'The model returned no reply.'), { log })
    return { text: text.trim(), pictures, log }
  }
  const memoryOf = (id) => ({ saved: {}, pending: {}, ...store.readDoc(notesOf(id)) })
  function recall(id, run, step) {
    const { saved, pending } = memoryOf(id)
    return Object.assign({}, saved, ...Object.entries(pending[run] ?? {}).filter(([one]) => one !== step).map(([, changes]) => changes))
  }
  function remember(id, run, step, changes) {
    const { saved, pending } = memoryOf(id)
    if (!changes && !pending[run]?.[step]) return
    store.writeDoc(notesOf(id), { saved, pending: { ...pending, [run]: { ...pending[run], [step]: changes ?? {} } } })
  }
  /** What a run learned counts only once it has ended well, so that nothing is lost with a failed one. Tests of the editor leave no trace. */
  function settle({ id: run, workflow: id, by }, plan) {
    const { saved, pending } = memoryOf(id)
    if (!pending[run] || by === EDITOR) return
    const { [run]: learned, ...others } = pending
    const kept = Object.fromEntries(Object.entries(others).filter(([one]) => find(one)))
    store.writeDoc(notesOf(id), { saved: Object.assign({}, saved, ...plan.steps.map((step) => learned[step.id])), pending: kept })
  }
  function pump() {
    if (closed) return
    const line = [...active.values()].filter(({ waits }) => waits).sort((a, b) => a.runner.run.startedAt - b.runner.run.startedAt)
    for (const one of line) {
      const going = [...active.values()].filter(({ waits }) => !waits)
      if (going.filter(({ runner }) => runner.working).length >= running) return
      if (going.some(({ plan }) => plan.id === one.plan.id)) continue
      one.waits = false
      one.runner.go()
    }
  }
  function launch(plan, run) {
    const runner = startFlowRun({
      plan, run, queue, onChange: changed, newId, now, ...(limits && { limits }),
      ask: (step, question, signal) => questions(() => ask(plan, run.id, step, question, signal), signal),
      runScript: async (step, given, signal) => {
        const { memory, ...result } = await pipeline.step({ workflow: plan.id, run: run.id, files: plan.files, step: step.id, given, memory: recall(plan.id, run.id, step.id) }, signal)
        if (!signal.aborted) remember(plan.id, run.id, step.id, memory)
        return result
      },
      readLog: (step) => pipeline.log({ workflow: plan.id, run: run.id, step: step.id }),
    })
    active.set(run.id, { plan, runner, waits: true })
    return runner
  }

  for (const id of all.keys()) {
    const { runs: saved = [], plans = {} } = store.readDoc(docOf(id)) ?? {}
    const settled = saved.map((run) => {
      if (run.state !== 'working') return run
      return plans[run.id]?.files ? resumed(run) : { ...run, state: /** @type {const} */ ('failed'), endedAt: now(), steps: Object.fromEntries(Object.entries(run.steps).map(([step, one]) => [step, ['waiting', 'working', 'asking'].includes(one.state) ? { state: /** @type {const} */ ('skipped') } : one])) }
    })
    runs.set(id, settled)
    for (const run of settled) if (run.state === 'working') launch(plans[run.id], run)
    if (settled.some((run, at) => run !== saved[at])) store.writeDoc(docOf(id), { runs: settled, plans })
  }
  setImmediate(() => {
    pump()
    for (const { id, old, files } of [...all.values()]) if (old && !closed) void write({ id, files }, 'user').then(() => trust(id, true), (error) => console.error(error))
  })

  const find = (id) => [...runs.values()].flat().find((run) => run.id === id)
  const lineUp = (id, run) => {
    if ([...active.values()].filter(({ waits }) => waits).length >= MAX_LINE) throw new ChatError('limit', 'Too many runs are waiting already. Try again later.')
    const plan = get(id)
    if (problems(plan, chat().status().agents).length > 0) throw invalid('This workflow cannot run yet. The board shows what is missing.')
    const before = runs.get(id)
    const first = run(plan)
    launch(plan, first)
    try {
      keep(first)
    } catch (error) {
      active.delete(first.id)
      runs.set(id, before ?? [])
      throw error
    }
    const kept = new Set(runs.get(id).map((one) => one.id))
    pipeline.clean(id, [TRIAL, ...kept]).catch(() => {})
    news.runs.add(first.id)
    onChange()
    pump()
  }

  function write({ id, files, before }, by) {
    const work = async () => {
      const start = get(id)
      const paths = Object.entries(Object(files))
      if (paths.length === 0) throw invalid()
      for (const [path, text] of Object.entries(before ?? {})) if ((start.files[path] ?? null) !== text) throw new ChatError('conflict', 'Someone has just changed this file. Copy your text and open it again.')
      const next = paths.reduce((all, [path, text]) => putFile(all, path, text), start.files)
      const plan = await pipeline.plan(next)
      const workflow = get(id)
      const code = plan.steps && Object.fromEntries(plan.steps.map(({ id, line, last, takes, retries, minutes, each, returns }) => [id, { ...(line && { line, last }), ...(takes && { takes }), ...(retries && { retries }), ...(minutes && { minutes }), ...(each && { each }), ...(returns && { returns }) }]))
      const wrong = plan.error && { path: plan.path, text: plan.error, ...(plan.line && { line: plan.line }) }
      let ops = paths.map(([path, text], at) => ({ op: 'write', path, text, ...(at === paths.length - 1 && (wrong ? { error: wrong } : { code })) }))
      if (!wrong) {
        try {
          const written = applyOps(workflow, ops)
          ops = [...ops, ...redraw(written, plan)]
        } catch (error) {
          if (!(error instanceof ChatError)) throw error
          delete ops.at(-1).code
          ops.at(-1).error = { path: 'main.py', text: error.message }
        }
      }
      if (by !== 'user') trust(id, false)
      return commit({ ...workflow, old: undefined }, ops, by)
    }
    const last = (writing.get(id) ?? Promise.resolve()).catch(() => {}).then(work)
    const tracked = last.finally(() => {
      if (writing.get(id) === tracked) writing.delete(id)
    })
    tracked.catch(() => {})
    writing.set(id, tracked)
    return last
  }
  function commit(workflow, ops, by) {
    let next = workflow
    const edits = ops.map((op) => {
      next = applyOp(next, op)
      return { rev: next.rev, by, op }
    })
    next = { ...next, updatedAt: now() }
    save(next)
    news.edits[workflow.id] = [...(news.edits[workflow.id] ?? []), ...edits]
    return next
  }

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
    create({ id, name, owner }) {
      const known = all.get(id)
      if (known) return known
      const workflow = newWorkflow({ id, name, now: now(), owner })
      if (all.size >= MAX_WORKFLOWS) throw new ChatError('limit', 'There can be at most 100 workflows. Remove some first.')
      save(workflow)
      trust(id, true)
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
      if (ops.some((op) => !['move', 'rename', 'own'].includes(op?.op))) throw invalid('Workflows are changed in their code now. Update the app to see it.')
      if (ops.some((op) => op.op === 'own' && !chat().agents().includes(op.agent))) throw new ChatError('not-found', 'This agent no longer exists. Choose another one.')
      if (rev !== workflow.rev) throw new ChatError('conflict', 'Someone has just changed this workflow. Try again.')
      return commit(workflow, ops, by)
    },
    write,
    trusts: (id) => pipeline.sandboxed || trusted.has(id) || !all.get(id)?.steps.some(({ kind }) => kind === 'script'),
    trust: (id) => trust(id, true),
    memory: (id) => memoryOf(id).saved,
    forget(id) {
      get(id)
      store.writeDoc(notesOf(id), {})
    },
    async attempt({ id, step: wanted, given }, signal) {
      const plan = get(id)
      const step = plan.steps.find((one) => one.id === wanted)
      if (step?.kind === 'script') return pipeline.step({ workflow: id, run: TRIAL, files: plan.files, step: wanted, given, memory: memoryOf(id).saved }, signal)
      if (!step?.text || !['agent', 'check', 'end'].includes(step.kind)) throw invalid('This step cannot be tried.')
      const steps = Object.fromEntries(plan.steps.map((one) => {
        if (one.kind === 'start') return [one.id, { state: 'done' }]
        if (!Object.hasOwn(given, one.id) || given[one.id] === null) return [one.id, { state: 'skipped' }]
        const json = typeof given[one.id] !== 'string'
        const text = json ? JSON.stringify(given[one.id]) : given[one.id]
        return [one.id, { state: 'done', text, ...(json && { json }), ...(one.kind === 'check' && { answer: readVerdict(text) }) }]
      }))
      const run = { id: `trial-${newId()}`, input: given.input ?? '', steps }
      return askStep({ plan, run, step, newId, signal, ask: (_step, question, signal) => ask(plan, run.id, step, question, signal) })
    },
    remove({ id }) {
      if (!all.has(id)) return
      for (const { plan, runner } of [...active.values()]) if (plan.id === id) runner.stop()
      save(undefined, id)
      writing.delete(id)
      runs.delete(id)
      if (store.deleteDoc) {
        store.deleteDoc(docOf(id))
        store.deleteDoc(notesOf(id))
      } else {
        store.writeDoc(docOf(id), {})
        store.writeDoc(notesOf(id), {})
      }
      trust(id, false)
      pipeline.clean(id, []).catch(() => {})
      delete news.edits[id]
    },

    /** Only for the user: from the board, on a schedule they set, or by an agent they asked. A repeated request changes nothing. */
    start({ id, run, input = '' }, by = 'user') {
      get(id)
      if (!ID.test(run)) throw invalid()
      if (find(run)) return
      readInput(input)
      lineUp(id, (plan) => newRun(plan, { run, input: input.trim(), now: now(), by }))
      if (by === 'user') trust(id, true)
    },
    retry({ run, from }, by = 'user') {
      const before = find(run)
      if (!before) throw new ChatError('not-found', 'This run no longer exists.')
      if (active.has(run)) return
      if (before.state === 'done' && !from) throw invalid('This run has nothing left to do.')
      lineUp(before.workflow, (plan) => retried(before, plan, from))
      if (by === 'user') trust(before.workflow, true)
    },
    get job() {
      return {
        has: (id) => all.has(id),
        check(id, input) {
          get(id)
          readInput(input)
        },
        run: ({ id, input, by }) => {
          if (!this.trusts(id)) throw new ChatError('conflict', 'The code has changed since you last ran it. Run it once yourself.')
          if ([...active.values()].some(({ plan, waits }) => waits && plan.id === id)) throw new ChatError('conflict', 'This workflow is already waiting in line.')
          const run = newId()
          this.start({ id, run, input }, by)
          return run
        },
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
    /** Waits until a run is over. Without it, e.g. when its workflow was removed, there is nothing. */
    wait(id) {
      return new Promise((resolve) => {
        const watch = (run) => {
          if (run?.id !== id || run.state === 'working') return
          watchers.delete(watch)
          resolve(run)
        }
        const run = find(id)
        if (!run) return resolve(undefined)
        watchers.add(watch)
        watch(run)
      })
    },
    /** Waits until a run is over or only the user can move it. After `time` it gives back whatever there is. */
    settled(id, signal, time) {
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
