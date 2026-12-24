import { t, type Text } from '../i18n/index.ts'
import type { AgentId } from './agents.ts'
import type { Action, Turn } from '../types.ts'

/** Icons that both the computer and the phone draw. */
export type ActionIcon = 'edit' | 'search' | 'browser' | 'command' | 'file' | 'skill' | 'agent' | 'workflow' | 'tool' | 'token' | 'newAgent' | 'newChat' | 'branch' | 'group' | 'remove' | 'retry' | 'stop'
type Look = { icon: ActionIcon; working: Text; done: Text; failed?: Text; technical?: true }
export type Line = { id: string; agent: AgentId; text: string; detail?: string; at?: number; failed?: boolean; browser?: boolean }

/** The user refused, or it could not be done. */
const failed: Text = 'Nothing was changed'

/** How each kind of action looks. A kind this version does not know, e.g. from a newer server, looks like a tool. */
const looks: Record<string, Look> = {
  search: { icon: 'search', working: 'Searching the web', done: 'Searched the web', technical: true },
  browser: { icon: 'browser', working: 'Using the browser', done: 'Used the browser', technical: true },
  command: { icon: 'command', working: 'Working on the computer', done: 'Ran a command', technical: true },
  files: { icon: 'file', working: 'Working with files', done: 'Worked with files' },
  skill: { icon: 'skill', working: 'Reading a skill', done: 'Read a skill', technical: true },
  agent: { icon: 'agent', working: 'Waiting for {name}', done: '{name} replied', failed: '{name} did not reply' },
  workflow: { icon: 'workflow', working: 'Running a workflow', done: 'Ran a workflow', failed: 'The workflow did not finish' },
  request_workflow_edit: { icon: 'workflow', working: 'Waiting for the workflow editor', done: 'The workflow editor replied', failed: 'The workflow editor did not finish' },
  schedule_workflow: { icon: 'workflow', working: 'Setting a schedule', done: 'Set a schedule', failed: 'The schedule was not changed' },
  create_workflow: { icon: 'workflow', working: 'Creating a workflow', done: 'Created a workflow', failed },
  edit_workflow: { icon: 'workflow', working: 'Changing the workflow', done: 'Changed the workflow', failed },
  token: { icon: 'token', working: 'Using a token', done: 'Used a token', failed: 'Could not use a token' },
  app: { icon: 'tool', working: 'Using an app', done: 'Used an app', failed: 'Could not use an app' },
  title: { icon: 'edit', working: 'Renaming the chat', done: 'Renamed the chat' },
  // Changes in the app itself, named like the actions in core/control.js.
  read_app: { icon: 'search', working: 'Looking around Meldbot', done: 'Looked around Meldbot', failed: 'Could not look around Meldbot', technical: true },
  create_agent: { icon: 'newAgent', working: 'Creating an agent', done: 'Created an agent', failed },
  edit_agent: { icon: 'edit', working: 'Changing an agent', done: 'Changed an agent', failed },
  remove_agent: { icon: 'remove', working: 'Removing an agent', done: 'Removed an agent', failed },
  set_instructions: { icon: 'edit', working: 'Changing instructions', done: 'Changed instructions', failed },
  save_skill: { icon: 'skill', working: 'Saving a skill', done: 'Saved a skill', failed },
  remove_skill: { icon: 'remove', working: 'Removing a skill', done: 'Removed a skill', failed },
  new_chat: { icon: 'newChat', working: 'Opening a new chat', done: 'Opened a new chat', failed },
  set_chat_title: { icon: 'edit', working: 'Renaming a chat', done: 'Renamed a chat', failed },
  branch_chat: { icon: 'branch', working: 'Copying a chat', done: 'Copied a chat', failed },
  remove_chat: { icon: 'remove', working: 'Deleting a chat', done: 'Deleted a chat', failed },
  restore_chat: { icon: 'retry', working: 'Restoring a chat', done: 'Restored a chat', failed },
  stop_reply: { icon: 'stop', working: 'Stopping a reply', done: 'Stopped a reply', failed },
  place_agent: { icon: 'group', working: 'Arranging the agents', done: 'Arranged the agents', failed },
  edit_group: { icon: 'group', working: 'Changing a group', done: 'Changed a group', failed },
  remove_group: { icon: 'group', working: 'Removing a group', done: 'Removed a group', failed },
  tool: { icon: 'tool', working: 'Working on it', done: 'Used a tool', technical: true },
}

/** @param nameOf the name of the agent being waited for */
export function describeAction({ kind, state, target }: Action, nameOf: (id?: string) => string) {
  const look = looks[kind] ?? looks.tool
  const text = state === 'working' ? look.working : (state === 'failed' && look.failed) || look.done
  return { icon: look.icon, text: t(text, { name: nameOf(target) }) }
}

const isWriting = ({ tail }: Turn) => {
  const last = tail.findLast(({ role }) => role === 'assistant')
  return Boolean(last?.text && !last.step && !last.team)
}

const currentOf = ({ actions = [] }: Turn, agent: AgentId) => actions.findLast((action) => action.agent === agent && action.state === 'working')

export function statusOf(turn: Turn, agent: AgentId, nameOf: (id?: string) => string) {
  const told = turn.doing?.[agent]
  if (told) return told
  const current = currentOf(turn, agent)
  if (current) return describeAction(current, nameOf).text
  return isWriting(turn) ? t('Writing the reply') : t('Thinking')
}

/**
 * The task of everyone at work and what is already behind. Waiting for someone who is visibly working says nothing new,
 * so it is left out.
 */
export function activityOf(turn: Turn, main: AgentId, nameOf: (id?: string) => string): { now: Line[]; past: Line[] } {
  const { actions = [], tasks = [], doing = {} } = turn
  const working = actions.filter(({ state }) => state === 'working')
  const waits = working.filter(({ target }) => target)
  const waiting = new Set(waits.map(({ agent }) => agent))
  const busy = working.filter(({ agent, target }) => target || !waiting.has(agent)).map(({ agent, target }) => target ?? agent)
  const crew = [...new Set(busy)].filter((agent) => !waiting.has(agent))
  const agents = crew.length > 0 ? crew : [main]
  const latest = (agent: AgentId) => tasks.findLast((task) => task.agent === agent)

  const now = agents.map((agent): Line => {
    const wait = waits.findLast(({ target }) => target === agent)
    const text = doing[agent] || wait?.detail || statusOf(turn, agent, nameOf)
    const at = doing[agent] ? latest(agent)?.at : (wait ?? currentOf(turn, agent))?.at
    return { id: agent, agent, text, at, browser: actions.some((action) => action.agent === agent && action.kind === 'browser') }
  })
  const finished = tasks
    .filter((task) => !(agents.includes(task.agent) && doing[task.agent] === task.text && latest(task.agent) === task))
    .map(({ agent, text, at }): Line => ({ id: `${agent}-${at}-${text}`, agent, text, at }))
  const events = actions
    .filter(({ kind, state }) => state !== 'working' && !(looks[kind] ?? looks.tool).technical)
    .map((action): Line => ({ id: action.id, agent: action.agent, text: describeAction(action, nameOf).text, detail: action.detail, at: action.at, failed: action.state === 'failed' }))
  return { now, past: [...finished, ...events].sort((a, b) => a.at! - b.at!) }
}

/** Time as 0:07 or 12:30. */
export const elapsed = (since: number, now = Date.now()) => {
  const seconds = Math.max(0, Math.floor((now - since) / 1000))
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
}
