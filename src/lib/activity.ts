import { t, type Text } from '../i18n/index.ts'
import type { AgentId } from './agents.ts'
import type { Action, Deed, Turn } from '../types.ts'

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
  archive_task: 'Archiving a task',
  show_task_pictures: 'Showing a picture',
  title: 'Renaming the chat',
  message_agent: 'Writing to another agent',
  search_chat: 'Looking back in the chat',
  list_files: 'Looking through its files',
  read_file: 'Reading a file',
  write_file: 'Saving a file',
  delete_file: 'Deleting a file',
  show_image: 'Showing a picture',
  make_image: 'Making a picture',
  reveal_token: 'Reading a token',
  request_token: 'Asking for a token',
  find_app_action: 'Looking for what an app can do',
  read_workflow: 'Reading the workflow',
  read_run: 'Looking at a run',
  clear_memory: 'Clearing what the workflow remembers',
  // Changes in the app itself, named like the actions in core/control.js.
  read_app: 'Looking around Meldbot',
  create_agent: 'Creating an agent',
  edit_agent: 'Changing an agent',
  remove_agent: 'Removing an agent',
  set_model: 'Changing the model',
  set_instructions: 'Changing instructions',
  save_skill: 'Saving a skill',
  remove_skill: 'Removing a skill',
  open_thread: 'Opening a thread',
  message_thread: 'Passing work to a thread',
  tell_main_chat: 'Writing to the main chat',
  archive_chat: 'Archiving a thread',
  new_chat: 'Opening a new chat',
  set_chat_title: 'Renaming a chat',
  set_thread: 'Changing a thread',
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

const short: Record<string, Text> = {
  search: 'Web search',
  browser: 'Browser',
  files: 'File changes',
  tool: 'Other action',
}
export const nameDeed = ({ kind }: Pick<Deed, 'kind'>) => t(short[kind] ?? texts[kind] ?? short.tool)

export function statusOf({ doing, actions, writing }: Turn, agent: AgentId, nameOf: (id?: string) => string) {
  const told = doing?.[agent]
  if (told) return told
  const current = actions?.findLast((action) => action.agent === agent && action.state === 'working')
  if (current) return describeAction(current, nameOf)
  return writing ? t('Writing the reply') : t('Thinking')
}
