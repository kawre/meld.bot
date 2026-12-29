// The rules of workflows: what a board may look like and how a change is applied. Every device and the server use the same
// functions, so a change made on a device looks at once the way the server will save it.
import { ChatError } from './ports.js'

/**
 * @typedef {import('../src/types.ts').Workflow} Workflow
 * @typedef {import('../src/types.ts').FlowStep} FlowStep
 * @typedef {import('../src/types.ts').FlowLink} FlowLink
 * @typedef {import('../src/types.ts').FlowOp} FlowOp
 * @typedef {import('../src/types.ts').FlowRun} FlowRun
 */

export const KINDS = /** @type {const} */ (['start', 'agent', 'script', 'check', 'ask', 'end'])
export const LIMITS = { steps: 40, title: 40, name: 80, text: 4000, /** What the user gives a run or answers to a step. */ input: 20_000, files: 20, code: 200_000 }
/** So many of the latest runs of each workflow are kept. */
export const KEPT_RUNS = 5
/** A step on the board, the smallest space around it and the grid it sticks to. */
export const SIZE = { width: 208, height: 88 }
export const GAP = { x: 72, y: 32 }
export const GRID = 8
const COLUMN = SIZE.width + GAP.x
const ROW = SIZE.height + GAP.y
const FAR = 100_000
/** Whoever works on a step without a choice. */
const LEAD = 'meldbot'
export const EDITOR = 'editor'

const ID = /^[\w-]{1,64}$/
const invalid = (message) => new ChatError('invalid', message)
const line = (raw) => (typeof raw === 'string' ? raw.replace(/\s+/g, ' ').trim() : '')
const works = (kind) => kind === 'agent' || kind === 'check'
const PATH = /^(?!.*(?:^|\/)\.)[\w.-]{1,60}(?:\/[\w.-]{1,60}){0,4}$/
export const MAIN = 'main.py'
export const BLANK = 'from meldbot import *\n'

/** @param {Record<string, string>} files @param {string} path @param {string | null} text */
export function putFile(files, path, text) {
  if (typeof path !== 'string' || !PATH.test(path) || path === 'meldbot.py') throw invalid('This is not a good name for a file.')
  if (text === null) {
    if (path === MAIN) throw invalid('main.py is the workflow itself, so it cannot be removed.')
    const { [path]: gone, ...rest } = files
    if (gone === undefined) throw new ChatError('not-found', 'This file no longer exists.')
    return rest
  }
  if (typeof text !== 'string') throw invalid('Invalid data.')
  const next = { ...files, [path]: text.replaceAll('\r\n', '\n') }
  if (Object.keys(next).length > LIMITS.files) throw new ChatError('limit', 'A workflow can have at most 20 files.')
  if (Object.values(next).reduce((sum, one) => sum + one.length, 0) > LIMITS.code) throw new ChatError('limit', 'The files of a workflow are too long together.')
  return next
}
export const snap = (/** @type {number} */ value) => Math.round(value / GRID) * GRID || 0

/** @param {Workflow} workflow @param {Record<string, unknown>} agents */
export const ownerOf = ({ owner }, agents) => (owner && Object.hasOwn(agents, owner) ? owner : LEAD)

/** The id of the chat beside the board, known before the server answers. */
export const chatOf = (/** @type {string} */ id) => `flow-${id}`

function readTitle(raw) {
  const title = line(raw)
  if (!title) throw invalid('A step needs a title.')
  if (title.length > LIMITS.title) throw invalid('The title of a step can have at most 40 characters.')
  return title
}
export function readName(/** @type {unknown} */ raw) {
  const name = line(raw)
  if (!name) throw invalid('A workflow needs a name.')
  if (name.length > LIMITS.name) throw invalid('The name of a workflow can have at most 80 characters.')
  return name
}
function readText(raw) {
  if (typeof raw !== 'string') throw invalid('Invalid data.')
  if (raw.length > LIMITS.text) throw invalid('The text of a step can have at most 4000 characters.')
  return raw.trim()
}
function readPlace(x, y) {
  if (![x, y].every((value) => Number.isFinite(value) && Math.abs(value) <= FAR)) throw invalid('Invalid data.')
  return { x: snap(x), y: snap(y) }
}
/** Only an agent and a check are done by someone. */
const readAgent = (kind, agent = LEAD) => {
  if (!works(kind)) return {}
  if (!ID.test(agent)) throw invalid('Invalid data.')
  return { agent }
}

/**
 * A new, almost empty board.
 * @param {{id: string, name: string, now: number, owner?: string}} options
 * @returns {Workflow}
 */
export function newWorkflow({ id, name, now, owner }) {
  // The id of the chat has to fit as well.
  if (!ID.test(id) || id.length > 50) throw invalid('Invalid data.')
  return { id, name: readName(name), steps: [{ id: 'start', kind: 'start', title: 'Start', text: '', x: 0, y: 0 }], links: [], files: { [MAIN]: BLANK }, code: {}, rev: 0, updatedAt: now, chat: chatOf(id), ...(owner && { owner }) }
}

/** @param {Workflow} workflow @param {string} id */
function get({ steps }, id) {
  const step = steps.find((one) => one.id === id)
  if (!step) throw new ChatError('not-found', 'This step no longer exists.')
  return step
}
/** Whether the work can get from one step to another. */
export function leads(/** @type {FlowLink[]} */ links, /** @type {string} */ from, /** @type {string} */ to) {
  const seen = new Set([from])
  // A set also hands out what is added while going through it.
  for (const id of seen) for (const link of links) if (link.from === id) seen.add(link.to)
  return seen.has(to)
}

/** @type {{[Op in FlowOp['op']]: (workflow: Workflow, op: any) => Partial<Workflow>}} */
const apply = {
  add(workflow, { step }) {
    const { id, kind, title, text, agent, x, y } = Object(step)
    if (!ID.test(id) || !KINDS.includes(kind) || kind === 'start') throw invalid('Invalid data.')
    if (workflow.steps.some((one) => one.id === id)) throw invalid('This step is already on the board.')
    if (workflow.steps.length >= LIMITS.steps) throw new ChatError('limit', 'A workflow can have at most 40 steps.')
    return { steps: [...workflow.steps, { id, kind, title: readTitle(title), text: readText(text), ...readAgent(kind, agent), ...readPlace(x, y) }] }
  },
  change(workflow, { id, change }) {
    const { agent: before, ...step } = get(workflow, id)
    const { title = step.title, text = step.text, kind = step.kind, agent = before } = Object(change)
    if (!KINDS.includes(kind)) throw invalid('Invalid data.')
    if (kind !== step.kind && [kind, step.kind].includes('start')) throw invalid('A workflow has exactly one start.')
    const next = { ...step, kind, title: readTitle(title), text: readText(text), ...readAgent(kind, agent) }
    const steps = workflow.steps.map((one) => (one.id === id ? next : one))
    if (kind === step.kind) return { steps }
    const out = workflow.links.filter(({ from }) => from === id)
    if (kind === 'end' && out.length > 0) throw invalid('Nothing can follow an end.')
    if (kind === 'check' && out.length > 2) throw invalid('A check has one way for yes and one for no.')
    let links = workflow.links
    if (kind === 'check') links = links.map((link) => (link.from === id ? { ...link, when: link === out[0] ? 'yes' : 'no' } : link))
    // Both ways could lead to the same step.
    if (step.kind === 'check') {
      links = links.filter((link) => link.from !== id || out.find(({ to }) => to === link.to) === link)
        .map((link) => (link.from === id ? { from: link.from, to: link.to } : link))
    }
    return { steps, links }
  },
  move(workflow, { id, x, y }) {
    const place = readPlace(x, y)
    get(workflow, id)
    return { steps: workflow.steps.map((one) => (one.id === id ? { ...one, ...place } : one)) }
  },
  remove(workflow, { id }) {
    if (get(workflow, id).kind === 'start') throw invalid('The start cannot be removed.')
    return { steps: workflow.steps.filter((one) => one.id !== id), links: workflow.links.filter(({ from, to }) => from !== id && to !== id) }
  },
  link(workflow, { link }) {
    const { from, to, when } = Object(link)
    const { kind } = get(workflow, from)
    if (get(workflow, to).kind === 'start') throw invalid('Nothing can lead to the start.')
    if (kind === 'end') throw invalid('Nothing can follow an end.')
    if (kind === 'check' && !['yes', 'no'].includes(when)) throw invalid('Say whether this way is for yes or for no.')
    if (kind !== 'check' && when !== undefined) throw invalid('Only a check has ways for yes and no.')
    if (workflow.links.some((one) => one.from === from && one.to === to && one.when === when)) throw invalid('These steps are already connected.')
    if (kind === 'check' && workflow.links.some((one) => one.from === from && one.when === when)) throw invalid('A check has one way for yes and one for no.')
    if (leads(workflow.links, to, from)) throw invalid('Steps cannot go in a circle.')
    return { links: [...workflow.links, { from, to, ...(when && { when }) }] }
  },
  unlink(workflow, { from, to, when }) {
    const links = workflow.links.filter((one) => one.from !== from || one.to !== to || (when !== undefined && one.when !== when))
    if (links.length === workflow.links.length) throw new ChatError('not-found', 'These steps are not connected.')
    return { links }
  },
  rename: (_, { name }) => ({ name: readName(name) }),
  own(_, { agent }) {
    if (!ID.test(agent)) throw invalid('Invalid data.')
    return { owner: agent }
  },
  write: ({ files = {}, code: before = {}, error: old }, { path, text, code, error }) => ({
    files: putFile(files, path, text),
    code: code ?? before,
    error: code ? undefined : error ?? old,
  }),
}

/**
 * The board after one change. Throws a ChatError when the change is not allowed; the given workflow stays as it was.
 * @param {Workflow} workflow
 * @param {FlowOp} op
 * @returns {Workflow}
 */
export function applyOp(workflow, op) {
  if (!Object.hasOwn(apply, op?.op ?? '')) throw invalid('Invalid data.')
  return { ...workflow, ...apply[op.op](workflow, op), rev: workflow.rev + 1 }
}
/**
 * What turns the board into the one its code describes.
 * @param {Workflow} workflow
 * @param {{steps: any[], links: FlowLink[]}} plan
 * @returns {FlowOp[]}
 */
export function redraw(workflow, plan) {
  const ops = []
  let now = workflow
  const put = (op) => {
    now = applyOp(now, op)
    ops.push(op)
  }
  const same = (a) => (b) => a.from === b.from && a.to === b.to && a.when === b.when
  const next = new Map(plan.steps.map((step) => [step.id, step]))
  for (const { id, kind } of workflow.steps) if (next.get(id)?.kind !== kind) put({ op: 'remove', id })
  for (const link of [...now.links]) if (!plan.links.some(same(link))) put({ op: 'unlink', ...link })
  for (const { id, kind, title, text, agent } of plan.steps) {
    const known = now.steps.find((one) => one.id === id)
    const after = plan.links.filter(({ to }) => to === id).map(({ from }) => from)
    if (!known) put({ op: 'add', step: { id, kind, title, text, ...(agent && { agent }), ...place(now, { after }) } })
    else if (known.title !== title || known.text !== text.trim() || known.agent !== agent) put({ op: 'change', id, change: { title, text, ...(agent && { agent }) } })
    for (const link of plan.links) if (link.to === id && !now.links.some(same(link))) put({ op: 'link', link })
  }
  if (ops.some(({ op }) => op !== 'change')) for (const move of tidy(now)) put(move)
  return ops
}
export const applyOps = (/** @type {Workflow} */ workflow, /** @type {FlowOp[]} */ ops) => ops.reduce(applyOp, workflow)

const collides = (a, b) => Math.abs(a.x - b.x) < COLUMN && Math.abs(a.y - b.y) < ROW

/**
 * A free spot for a step: right after those it follows, or after everything when it follows none.
 * @param {Workflow} workflow
 * @param {{id?: string, after?: string[]}} step one from the board, or a new one with the ids it is going to follow
 */
export function place({ steps, links }, { id, after = links.filter(({ to }) => to === id).map(({ from }) => from) }) {
  const others = steps.filter((one) => one.id !== id)
  const before = others.filter((one) => after.includes(one.id))
  const last = before.length > 0 ? before : others.filter(({ x }) => x === Math.max(...others.map((one) => one.x)))
  if (last.length === 0) return { x: 0, y: 0 }
  const x = snap(Math.max(...last.map((one) => one.x)) + COLUMN)
  const middle = snap(last.reduce((sum, one) => sum + one.y, 0) / last.length)
  // By turns below and above: 0, 1, -1, 2, -2…
  for (let turn = 0; ; turn++) {
    const y = middle + (turn % 2 ? 1 : -1) * Math.ceil(turn / 2) * ROW
    if (!others.some((one) => collides(one, { x, y }))) return { x, y: y || 0 }
  }
}

/**
 * Moves for a clean layout: steps in columns from left to right, each after everything it waits for.
 * The start stays in its place.
 * @param {Workflow} workflow
 * @returns {Extract<FlowOp, {op: 'move'}>[]}
 */
export function tidy(workflow) {
  return layout(workflow).moves
}

export function layout({ steps, links }) {
  const routes = new Map()
  const start = steps.find(({ kind }) => kind === 'start') ?? steps[0]
  if (!start) return { moves: [], routes }
  const depths = new Map()
  const depth = (id) => {
    if (!depths.has(id)) {
      const before = links.filter(({ to }) => to === id).map(({ from }) => depth(from) + 1)
      // What nothing leads to stands with the first steps, not beside the start.
      depths.set(id, before.length > 0 ? Math.max(...before) : id === start.id ? 0 : 1)
    }
    return depths.get(id)
  }
  const columns = []
  const put = (at, slot) => (columns[at] ??= []).push(slot)
  // Yes goes above no.
  const order = { yes: 0, no: 1 }
  for (const { id } of steps) put(depth(id), { id, before: [] })
  const slotOf = (id) => columns[depth(id)].find((slot) => slot.id === id)
  for (const link of links) {
    const { from, to, when } = link
    let before = slotOf(from)
    // A link over several columns keeps a free spot in each, so that it does not run through other steps.
    for (let at = depth(from) + 1; at < depth(to); at++) {
      const spot = { link, before: [{ slot: before, when }] }
      put(at, spot)
      before = spot
    }
    slotOf(to).before.push({ slot: before, when })
  }
  const moves = []
  for (const [at, column] of columns.entries()) {
    for (const [index, slot] of column.entries()) {
      const { before } = slot
      slot.wish = before.length > 0 ? before.reduce((sum, { slot, when }) => sum + slot.row + (order[when] ?? 0.5) / 100, 0) / before.length : Infinity
      slot.index = index
    }
    column.sort((a, b) => (a.wish === b.wish ? 0 : a.wish - b.wish) || a.index - b.index)
    for (const [index, slot] of column.entries()) {
      slot.row = index - (column.length - 1) / 2
      const x = snap(start.x + at * COLUMN)
      const y = snap(start.y + slot.row * ROW)
      if (slot.link) {
        if (!routes.has(slot.link)) routes.set(slot.link, [])
        routes.get(slot.link).push({ x, y })
        continue
      }
      const step = steps.find(({ id }) => id === slot.id)
      if (step.x !== x || step.y !== y) moves.push({ op: 'move', id: slot.id, x, y })
    }
  }
  return { moves, routes }
}

/**
 * What keeps a workflow from running. The texts are in English and have translations like errors of the server.
 * @param {Workflow} workflow
 * @param {Record<string, {ready: boolean}>} [agents] `status.agents`; without them nobody checks who works on the steps
 * @returns {{step?: string, text: string}[]}
 */
export function problems({ steps, links, error }, agents) {
  if (error) return [{ text: `${error.path}${error.line ? `:${error.line}` : ''} ${error.text}` }]
  const start = steps.find(({ kind }) => kind === 'start')
  const found = steps.flatMap(({ id, kind, text, agent }) => {
    const out = links.filter(({ from }) => from === id)
    const all = []
    if (kind !== 'start' && !leads(links, start?.id ?? '', id)) all.push('Nothing leads to this step from the start.')
    if (kind === 'agent' && !text) all.push('Say what to do in this step.')
    if (kind === 'script' && !text) all.push('Write the command to run in this step.')
    if (kind === 'check' && !text) all.push('Write a question that can be answered with yes or no.')
    if (kind === 'ask' && !text) all.push('Write the question for this step.')
    if (kind === 'check' && out.length === 0) all.push('Connect what happens after yes or after no.')
    if (works(kind) && agents) {
      const job = Object.hasOwn(agents, agent) ? agents[agent] : undefined
      if (!job) all.push('This agent no longer exists. Choose another one.')
      else if (!job.ready) all.push('This agent has no working account.')
    }
    return all.map((text) => ({ step: id, text }))
  })
  return steps.some(({ kind }) => kind !== 'start' && kind !== 'end') ? found : [{ text: 'Add at least one step between the start and the end.' }, ...found]
}

/**
 * A run that is just beginning.
 * @param {Workflow} workflow
 * @param {{run: string, input: string, now: number, by?: string}} options
 * @returns {FlowRun}
 */
export const newRun = ({ id, rev, steps }, { run, input, now, by }) =>
  ({ ...(by && { by }), id: run, workflow: id, rev, state: 'working', input, steps: Object.fromEntries(steps.map((step) => [step.id, { state: /** @type {const} */ ('waiting') }])), startedAt: now })

/** The runs worth keeping: the latest ones of each workflow, oldest first. @param {FlowRun[]} runs */
export function latestRuns(runs) {
  const sorted = [...runs].sort((a, b) => a.startedAt - b.startedAt)
  return sorted.filter((run, at) => sorted.slice(at + 1).filter(({ workflow }) => workflow === run.workflow).length < KEPT_RUNS)
}
