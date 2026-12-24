import { t, type Text } from '../i18n/index.ts'
import type { AgentId } from './agents.ts'
import type { Action, Turn } from '../types.ts'

/** What each kind of action is called. A kind this version does not know, e.g. from a newer server, looks like a tool. */
const texts: Record<string, Text> = {
  search: 'Searching the web',
  browser: 'Using the browser',
  command: 'Working on the computer',
  files: 'Working with files',
  skill: 'Reading a skill',
  agent: 'Waiting for {name}',
  workflow: 'Running a workflow',
  request_workflow_edit: 'Waiting for the workflow editor',
  schedule_workflow: 'Setting a schedule',
  create_workflow: 'Creating a workflow',
  try_step: 'Trying a step',
  test_workflow: 'Testing the workflow',
  edit_workflow: 'Changing the workflow',
  token: 'Using a token',
  app: 'Using an app',
  list_tasks: 'Looking through tasks',
  start_task: 'Handing out a task',
  read_task: 'Reading a task',
  message_task: 'Writing to a coding agent',
  stop_task: 'Stopping a task',
  title: 'Renaming the chat',
  // Changes in the app itself, named like the actions in core/control.js.
  read_app: 'Looking around Meldbot',
  create_agent: 'Creating an agent',
  edit_agent: 'Changing an agent',
  remove_agent: 'Removing an agent',
  set_instructions: 'Changing instructions',
  save_skill: 'Saving a skill',
  remove_skill: 'Removing a skill',
  new_chat: 'Opening a new chat',
  set_chat_title: 'Renaming a chat',
  branch_chat: 'Copying a chat',
  remove_chat: 'Deleting a chat',
  restore_chat: 'Restoring a chat',
  stop_reply: 'Stopping a reply',
  place_agent: 'Arranging the agents',
  edit_group: 'Changing a group',
  remove_group: 'Removing a group',
  tool: 'Working on it',
}

/** @param nameOf the name of the agent being waited for */
export const describeAction = ({ kind, target }: Pick<Action, 'kind' | 'target'>, nameOf: (id?: string) => string) =>
  t(texts[kind] ?? texts.tool, { name: nameOf(target) })

export function statusOf({ doing, actions, tail }: Turn, agent: AgentId, nameOf: (id?: string) => string) {
  const told = doing?.[agent]
  if (told) return told
  const current = actions?.findLast((action) => action.agent === agent && action.state === 'working')
  if (current) return describeAction(current, nameOf)
  const last = tail.findLast(({ role }) => role === 'assistant')
  return last?.text && !last.step && !last.team ? t('Writing the reply') : t('Thinking')
}
