import { t, type Text } from '../i18n/index.ts'
import type { Action, Turn } from '../types.ts'

/** Icons that both the computer and the phone draw. */
export type ActionIcon = 'edit' | 'search' | 'browser' | 'command' | 'file' | 'skill' | 'agent' | 'workflow' | 'tool' | 'token'
type Look = { icon: ActionIcon; working: Text; done: Text; failed?: Text }

/** How each kind of action looks. A kind this version does not know, e.g. from a newer server, looks like a tool. */
const looks: Record<string, Look> = {
  search: { icon: 'search', working: 'Searching the web', done: 'Searched the web' },
  browser: { icon: 'browser', working: 'Using the browser', done: 'Used the browser' },
  command: { icon: 'command', working: 'Running a command', done: 'Ran a command' },
  files: { icon: 'file', working: 'Working with files', done: 'Worked with files' },
  skill: { icon: 'skill', working: 'Reading a skill', done: 'Read a skill' },
  agent: { icon: 'agent', working: 'Waiting for {name}', done: '{name} replied', failed: '{name} did not reply' },
  workflow: { icon: 'workflow', working: 'Running a workflow', done: 'Ran a workflow' },
  token: { icon: 'token', working: 'Using a token', done: 'Used a token', failed: 'Could not use a token' },
  title: { icon: 'edit', working: 'Renaming the chat', done: 'Renamed the chat' },
  tool: { icon: 'tool', working: 'Using a tool', done: 'Used a tool' },
}

/** @param nameOf the name of the agent being waited for */
export function describeAction({ kind, state, target }: Action, nameOf: (id?: string) => string) {
  const look = looks[kind] ?? looks.tool
  const text = state === 'working' ? look.working : (state === 'failed' && look.failed) || look.done
  return { icon: look.icon, text: t(text, { name: nameOf(target) }) }
}

/**
 * What is happening right now and what is already behind. Waiting for someone who is visibly working says nothing new,
 * so it is left out as long as that agent has an action of its own.
 */
export function activityOf({ actions = [], tail }: Turn) {
  const working = actions.filter(({ state }) => state === 'working')
  /** An agent takes the place of the line that waited for it, so the lines do not jump as steps change. */
  const place = (action: Action) => {
    const waiting = working.findIndex(({ target }) => target === action.agent)
    return waiting < 0 ? working.indexOf(action) : waiting
  }
  const last = tail.findLast(({ role }) => role === 'assistant')
  return {
    now: working.filter(({ target }) => !target || !working.some(({ agent }) => agent === target)).toSorted((a, b) => place(a) - place(b)),
    past: actions.filter(({ state }) => state !== 'working'),
    /** Between actions: the reply is already being written, or the agent is thinking about the next step. */
    writing: Boolean(last?.text && !last.step && !last.team),
  }
}

/** Time as 0:07 or 12:30. */
export const elapsed = (since: number, now = Date.now()) => {
  const seconds = Math.max(0, Math.floor((now - since) / 1000))
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
}
