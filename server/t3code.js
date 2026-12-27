// T3 Code (https://github.com/pingdotgg/t3code) as a program with coding agents: it runs Claude Code, Codex and others, and lets outside agents in through MCP.
import { setTimeout } from 'node:timers/promises'
import { ChatError } from '../core/ports.js'
import { ASK_STATUS, readStatus } from '../core/task-status.js'
import { createClient, createSignIn } from './mcp.js'

const NAME = 'T3 Code'
const PATH = '/mcp'
const PAGES = 5
const RUNS = 50
const OLDER_PAGES = 20
const SENDS = 3
const SETTLES = 20
const TASKS = 30
const MESSAGES = 12
const MAX_TEXT = 20_000
/** The longest wait T3 Code allows is 45 seconds. */
const WAIT = 40_000
const EFFORTS = ['reasoningEffort', 'effort', 'thought_level', 'variant']
const UNSET = 't3:default'
const NO_EFFORT = 'This model no longer has the chosen effort.'
const PICTURES = ['image/gif', 'image/jpeg', 'image/png', 'image/webp']

const STATES = {
  idle: 'idle', completed: 'done', failed: 'failed', interrupted: 'stopped', cancelled: 'stopped', rolled_back: 'stopped',
}
const stateOf = (status) => STATES[status] ?? 'working'
/** A provider and its model in one word, e.g. "codex/gpt-6-luna". */
const modelOf = ({ providerInstanceId, model }) => (providerInstanceId && model ? `${providerInstanceId}/${model}` : undefined)

function effortOf({ options = [] }) {
  const option = EFFORTS.map((id) => options.find((one) => one.id === id)).find(Boolean)
  const levels = (option?.values ?? []).filter((value) => typeof value === 'string' && value !== UNSET)
  return levels.length > 0 ? { option: option.id, levels, ...(levels.includes(option.default) && { usual: option.default }) } : undefined
}
const optionsOf = (options) => (Array.isArray(options) ? Object.fromEntries(options.map(({ id, value }) => [id, value])) : { ...options })
const modelsOf = ({ providers = [] }) => providers.filter(({ models, canRunChildTask }) => canRunChildTask !== false && models?.length > 0).flatMap(({ providerInstanceId, displayName, models }) =>
  models.map((model) => ({ ...model, id: `${providerInstanceId}/${model.id}`, name: `${displayName ?? providerInstanceId}: ${model.label ?? model.id}` })))

/** The messages of one run, or of the whole thread, with the latest status the agent gave since it was last written to. */
function readItems(items, run) {
  const messages = []
  let status
  for (const { type, text, runId } of items) {
    if (!text || (run && runId !== run)) continue
    if (type === 'user_message') {
      status = undefined
      messages.push({ from: 'user', text: text.replace(ASK_STATUS, '') })
    } else if (type === 'assistant_message') {
      const said = readStatus(text)
      status = said.status ?? status
      if (said.text) messages.push({ from: 'agent', text: said.text })
    }
  }
  return { messages, ...(status && { status }) }
}

/** @returns {import('../core/ports.js').AdapterKind} */
export function createT3Code() {
  return {
    id: 't3code',
    name: NAME,
    about: 'Runs Claude Code, Codex and other coding agents in your projects.',
    example: 'https://computer.tailnet.ts.net',
    files: true,
    ...createSignIn({ name: NAME, path: PATH }),
    open(address, { token }) {
      const { call: request, upload: put } = createClient({ name: NAME, url: new URL(PATH, address).href, token })
      const client = {
        upload: put,
        call: (...given) => request(...given).catch((error) => {
          throw error?.reason === 'thread_not_found' ? new ChatError('not-found', error.message) : error
        }),
      }
      async function submit(tool, input, signal) {
        signal?.throwIfAborted()
        for (let left = SENDS - 1; ; left--) {
          try {
            return await client.call(tool, input, { patience: 60_000 })
          } catch (error) {
            if (error?.code !== 'network' || left === 0 || signal?.aborted) throw error
            await setTimeout(1000)
          }
        }
      }
      async function readThread(task, run, signal) {
        const read = (more) => client.call('t3_thread_read', { threadId: task, view: 'messages', limit: MESSAGES, maxCharsPerItem: MAX_TEXT, runLimit: RUNS, ...more }, { signal })
        const page = await read()
        const items = page.items ?? []
        const found = () => items.some(({ type, text, runId }) => type === 'assistant_message' && text && runId === run)
        let before = page.earlierPosition
        for (let left = OLDER_PAGES; run && left > 0 && before != null && !found(); left--) {
          const older = await read({ beforePosition: before })
          items.unshift(...(older.items ?? []))
          before = older.earlierPosition
        }
        return { ...page, items }
      }

      async function findEffort(model, signal) {
        for (const search of [undefined, model.slice(model.indexOf('/') + 1)]) {
          const found = modelsOf(await client.call('orchestrator_capabilities', search ? { search } : {}, { signal })).find(({ id }) => id === model)
          if (found) return effortOf(found)
        }
      }
      async function readEffort(task, signal) {
        const { modelSelection } = await client.call('t3_thread_configure', { threadId: task }, { signal })
        const known = await findEffort(modelOf({ providerInstanceId: modelSelection.instanceId, model: modelSelection.model }), signal)
        const set = known && optionsOf(modelSelection.options)[known.option]
        const effort = set && set !== UNSET ? set : known?.usual
        return { modelSelection, option: known?.option, efforts: known?.levels ?? [], ...(effort && { effort }) }
      }
      async function setEffort(task, effort, signal) {
        const { modelSelection, option, efforts } = await readEffort(task, signal)
        if (!efforts.includes(effort)) throw new ChatError('invalid', NO_EFFORT)
        await submit('t3_thread_configure', { threadId: task, modelSelection: { ...modelSelection, options: { ...optionsOf(modelSelection.options), [option]: effort } } }, signal)
      }

      async function projects(signal) {
        const found = []
        let cursor
        for (let page = 0; page < PAGES; page++) {
          const { projects = [], nextCursor } = await client.call('t3_project_list', cursor == null ? {} : { cursor }, { signal })
          found.push(...projects.map(({ id, title, workspaceRoot }) => ({ id, name: title, path: workspaceRoot })))
          cursor = nextCursor
          if (cursor == null) break
        }
        return found
      }
      /** Nothing has started yet when a file does not arrive. One that is never sent expires over there. */
      const upload = (files, signal) => Promise.all(files.map(async ({ name, type, data }) => {
        const file = { type: PICTURES.includes(type) ? 'image' : 'file', name: name.trim().slice(0, 255) || 'file', mimeType: type, sizeBytes: data.length }
        const { attachmentId, relativeUrl } = await client.call('t3_attachment_prepare_upload', { upload: file }, { signal })
        await client.upload(relativeUrl, data, { signal, patience: 60_000 })
        return { ...file, id: attachmentId }
      }))

      return {
        async places(signal) {
          const [places, catalog] = await Promise.all([projects(signal), client.call('orchestrator_capabilities', {}, { signal })])
          return {
            places,
            models: modelsOf(catalog).map((model) => {
              const effort = effortOf(model)
              return { id: model.id, name: model.name, ...(effort && { efforts: effort.levels, ...(effort.usual && { effort: effort.usual }) }) }
            }),
          }
        },
        async tasks({ place }, signal) {
          const { threads = [] } = await client.call('t3_thread_list', { ...(place ? { projectId: place } : { allProjects: true }), limit: TASKS }, { signal })
          return threads.map((thread) => ({ id: thread.threadId, title: thread.title, place: thread.projectId, state: thread.waitingForInput ? 'waiting' : stateOf(thread.status), model: modelOf(thread), ...(thread.settled && { archived: true }) }))
        },
        async start({ place, title, text, model, effort, base, files = [], request }, signal) {
          const known = effort && await findEffort(model, signal)
          if (effort && !known?.levels.includes(effort)) throw new ChatError('invalid', NO_EFFORT)
          const attachments = await upload(files, signal)
          const at = model?.indexOf('/')
          const { threadId, runId } = await submit('t3_thread_launch', {
            projectId: place, title, message: text + ASK_STATUS, clientRequestId: request,
            ...(attachments.length > 0 && { attachments }),
            ...(model && { modelSelection: { instanceId: model.slice(0, at), model: model.slice(at + 1), ...(effort && { options: { [known.option]: effort } }) } }),
            ...(base && { workspaceStrategy: { type: 'worktree', baseRef: base, startFromOrigin: base.startsWith('origin/') } }),
          }, signal)
          return { task: threadId, run: runId ?? undefined }
        },
        async read({ task, run, after, effort }, signal) {
          const { thread, items, recentRuns = [] } = await readThread(task, run, signal)
          const { efforts, effort: current } = effort ? await readEffort(task, signal) : {}
          const past = recentRuns.find(({ runId }) => runId === after)
          return {
            title: thread.title,
            state: thread.pendingRequestCount > 0 ? 'waiting' : stateOf(thread.status),
            model: modelOf(thread),
            ...(efforts && { efforts, ...(current && { effort: current }) }),
            ...(thread.branch && { branch: thread.branch }),
            ...((thread.activeRunId || thread.pendingBackgroundTasks?.some(({ awaited }) => awaited)) && { goesOn: true }),
            ...(thread.latestRunId && { latest: thread.latestRunId }),
            ...(past && { later: recentRuns.filter(({ ordinal }) => ordinal > past.ordinal).sort((a, b) => a.ordinal - b.ordinal).map(({ runId }) => runId) }),
            ...readItems(items, run),
          }
        },
        async send({ task, text, effort, files = [], request }, signal) {
          const attachments = await upload(files, signal)
          if (effort) await setEffort(task, effort, signal)
          const message = text + ASK_STATUS
          const { runId } = attachments.length > 0
            ? await submit('t3_thread_send_attachments', { threadId: task, message, attachments, clientRequestId: request }, signal)
            : await submit('t3_thread_send', { threadId: task, message, mode: 'auto', clientRequestId: request }, signal)
          return { task, run: runId ?? undefined }
        },
        async wait({ task, run }, signal) {
          const { status, timedOut, pendingQuestionRequestIds = [] } = await client.call('t3_thread_wait', { threadId: task, ...(run && { runId: run }), timeoutMs: WAIT }, { signal, patience: WAIT + 20_000 })
          if (pendingQuestionRequestIds.length > 0) return { state: 'waiting' }
          const state = stateOf(status)
          if (!timedOut && state !== 'working') return { state: state === 'idle' ? 'done' : state }
          // A request for a permission does not end the wait.
          const { thread, items = [] } = await client.call('t3_thread_read', { threadId: task, view: 'messages', limit: MESSAGES, maxCharsPerItem: MAX_TEXT }, { signal })
          const { status: said } = readItems(items, run)
          return { state: thread.pendingRequestCount > 0 ? 'waiting' : 'working', ...(said && { status: said }) }
        },
        async stop({ task }, signal) {
          await client.call('t3_thread_interrupt', { threadId: task }, { signal })
        },
        /** T3 Code calls this settling, and refuses it until a stopped thread has really ended. */
        async archive({ task, going }, signal) {
          if (going) await client.call('t3_thread_interrupt', { threadId: task, stop: true }, { signal })
          for (let left = going ? SETTLES - 1 : 0; ; left--) {
            try {
              await client.call('t3_thread_organize', { threadId: task, action: 'settle' }, { signal })
              return
            } catch (error) {
              if (error instanceof ChatError || left === 0 || signal?.aborted) throw error
              await setTimeout(1000, undefined, { signal })
            }
          }
        },
      }
    },
  }
}
