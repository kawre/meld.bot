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
  start_task: 'Starting a task',
  read_task: 'Reading a task',
  message_task: 'Writing to a task',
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
  open_thread: 'Creating a thread',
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
const finished: Record<string, Text> = {
  search: 'Searched the web',
  browser: 'Used the browser',
  command: 'Worked on the computer',
  files: 'Changed files',
  skill: 'Used a skill',
  agent: 'Asked another agent',
  workflow: 'Started a workflow',
  request_workflow_edit: 'Asked for a change in a workflow',
  schedule_workflow: 'Set a schedule',
  create_workflow: 'Created a workflow',
  try_step: 'Tried a step',
  test_workflow: 'Tested the workflow',
  edit_workflow: 'Changed the workflow',
  token: 'Used a token',
  app: 'Used an app',
  list_tasks: 'Looked through tasks',
  start_task: 'Handed out a task',
  read_task: 'Checked a task',
  message_task: 'Sent to a task',
  stop_task: 'Stopped a task',
  archive_task: 'Archived a task',
  show_task_pictures: 'Showed a picture',
  title: 'Renamed the chat',
  message_agent: 'Wrote to another agent',
  search_chat: 'Looked back in the chat',
  list_files: 'Looked through its files',
  read_file: 'Read a file',
  write_file: 'Saved a file',
  delete_file: 'Deleted a file',
  show_image: 'Showed a picture',
  make_image: 'Made a picture',
  reveal_token: 'Read a token',
  request_token: 'Asked for a token',
  find_app_action: 'Looked for what an app can do',
  read_workflow: 'Read the workflow',
  read_run: 'Looked at a run',
  clear_memory: 'Cleared what the workflow remembered',
  read_app: 'Looked around Meldbot',
  create_agent: 'Created an agent',
  edit_agent: 'Changed an agent',
  remove_agent: 'Removed an agent',
  set_model: 'Changed the model',
  set_instructions: 'Changed instructions',
  save_skill: 'Saved a skill',
  remove_skill: 'Removed a skill',
  open_thread: 'Created a thread',
  message_thread: 'Sent to a thread',
  tell_main_chat: 'Sent to the main chat',
  archive_chat: 'Archived a thread',
  new_chat: 'Opened a new chat',
  set_chat_title: 'Renamed a chat',
  set_thread: 'Changed a thread',
  branch_chat: 'Copied a chat',
  remove_chat: 'Deleted a chat',
  restore_chat: 'Restored a chat',
  stop_reply: 'Stopped a reply',
  place_agent: 'Arranged the agents',
  edit_group: 'Changed a group',
  remove_group: 'Removed a group',
}
export function nameDeed({ kind, state, thread }: Pick<Deed, 'kind' | 'thread'> & { state?: Deed['state'] }) {
  const known = (state === 'done' && finished[kind]) || short[kind] || texts[kind]
  if (known) return t(known)
  return t(!thread ? short.tool : state === 'done' ? 'Sent to a thread' : 'Writing to a thread')
}

export function statusOf({ doing, actions, writing }: Turn, agent: AgentId, nameOf: (id?: string) => string) {
  const told = doing?.[agent]
  if (told) return told
  const current = actions?.findLast((action) => action.agent === agent && action.state === 'working')
  if (current) return describeAction(current, nameOf)
  return writing ? t('Writing the reply') : t('Thinking')
}
