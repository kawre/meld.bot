import { t, type Text } from '../i18n/index.ts'
import type { Action, Turn } from '../types.ts'

/** Icons that both the computer and the phone draw. */
export type ActionIcon = 'edit' | 'search' | 'browser' | 'command' | 'file' | 'skill' | 'agent' | 'workflow' | 'tool' | 'token' | 'newAgent' | 'newChat' | 'branch' | 'group' | 'remove' | 'retry' | 'stop'
type Look = { icon: ActionIcon; working: Text; done: Text; failed?: Text }

/** The user refused, or it could not be done. */
const failed: Text = 'Nothing was changed'

/** How each kind of action looks. A kind this version does not know, e.g. from a newer server, looks like a tool. */
const looks: Record<string, Look> = {
  search: { icon: 'search', working: 'Searching the web', done: 'Searched the web' },
  browser: { icon: 'browser', working: 'Using the browser', done: 'Used the browser' },
  command: { icon: 'command', working: 'Running a command', done: 'Ran a command' },
  files: { icon: 'file', working: 'Working with files', done: 'Worked with files' },
  skill: { icon: 'skill', working: 'Reading a skill', done: 'Read a skill' },
  agent: { icon: 'agent', working: 'Waiting for {name}', done: '{name} replied', failed: '{name} did not reply' },
  workflow: { icon: 'workflow', working: 'Running a workflow', done: 'Ran a workflow', failed: 'The workflow did not finish' },
  request_workflow_edit: { icon: 'workflow', working: 'Waiting for the workflow editor', done: 'The workflow editor replied', failed: 'The workflow editor did not finish' },
  schedule_workflow: { icon: 'workflow', working: 'Setting a schedule', done: 'Set a schedule', failed: 'The schedule was not changed' },
  create_workflow: { icon: 'workflow', working: 'Creating a workflow', done: 'Created a workflow', failed },
  try_step: { icon: 'command', working: 'Trying a step', done: 'Tried a step', failed: 'The step did not work' },
  test_workflow: { icon: 'workflow', working: 'Testing the workflow', done: 'Tested the workflow', failed: 'The test found a problem' },
  edit_workflow: { icon: 'workflow', working: 'Changing the workflow', done: 'Changed the workflow', failed },
  token: { icon: 'token', working: 'Using a token', done: 'Used a token', failed: 'Could not use a token' },
  app: { icon: 'tool', working: 'Using an app', done: 'Used an app', failed: 'Could not use an app' },
  title: { icon: 'edit', working: 'Renaming the chat', done: 'Renamed the chat' },
  // Changes in the app itself, named like the actions in core/control.js.
  read_app: { icon: 'search', working: 'Looking around Meldbot', done: 'Looked around Meldbot', failed: 'Could not look around Meldbot' },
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
    now: working.filter(({ target }) => !target || !working.some(({ agent }) => agent === target)).sort((a, b) => place(a) - place(b)),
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
