// What an agent may do of everything the interface offers. This table decides, and test/control.test.js fails
// when the server learns a command that is missing here.

/**
 * - `free`: an agent may do it right away, because it is easy to undo and changes nothing about how agents behave
 * - `ask`: only after the user says yes to this very change
 * - `read`: an agent may only look, with `read_app`
 * - `never`: an agent does not get it at all
 * @typedef {object} Access
 * @property {'free' | 'ask' | 'read' | 'never'} level
 * @property {string} why
 * @property {string[]} [actions] the actions of `change_app` that lead to it
 */

/** @returns {Access} */
const free = (why, ...actions) => ({ level: 'free', why, actions })
/** @returns {Access} */
const ask = (why, ...actions) => ({ level: 'ask', why, actions })
/** @returns {Access} */
const read = (why) => ({ level: 'read', why })
/** @returns {Access} */
const never = (why) => ({ level: 'never', why })

/** Commands of server/api.js. `settings` does three different things, so each has its own line. */
export const COMMANDS = {
  'settings agents': ask('Changes the model, which can cost more.', 'set_model'),
  'settings shared': ask('Changes how the agent behaves in every chat.', 'set_instructions', 'save_skill', 'remove_skill'),
  'settings account': never('A setting: accounts and keys.'),
  rename: free('Easy to undo. A title the user gave needs their yes.', 'set_chat_title'),
  'thread-create': free('Only adds a thread. The agent can start work there, never more freely than in the chat it comes from. A purpose needs their yes, because it holds for every message.', 'open_thread'),
  'thread-pass': free('Only starts work in a thread that is already there, right after a message from the user. It is never freer than in the chat it comes from, and no permission goes along.', 'message_thread'),
  'thread-change': free('Easy to undo, also a new place in the tree. A purpose needs their yes, because it holds for every message.', 'set_thread'),
  'thread-order': never('The order of the list belongs to the user.'),
  branch: free('Only adds a copy.', 'branch_chat'),
  restore: free('Brings back what was deleted.', 'restore_chat'),
  remove: ask('After an hour nothing can bring the chat back.', 'remove_chat'),
  stop: ask('The rest of the reply is lost.', 'stop_reply'),
  archive: free('Only hides a thread, and it comes back with the next message.', 'archive_chat'),
  report: free('Only adds what the user reads in the main chat.', 'tell_main_chat'),
  'start-fresh': never('The main chat belongs to the user, who decides when to start it over.'),
  'keep-name': never('Says that the user has seen the new name of a thread.'),
  'memory-forget': never('What the agent knows of the user, corrected by the user.'),
  'thread-notes': never('The notes on a thread, corrected by the user. The agent reads them with `search_chat`.'),
  memory: never('What the agent knows of the user, corrected by the user. An agent has its own file for it, `.memory.md`.'),
  send: never('Speaks as the user.'),
  choose: never('Speaks as the user. The agent only shows the choice, with its own tool, `show_choice`.'),
  edit: never("Rewrites the user's own words."),
  retry: never('Asks again as the user and replaces the last reply.'),
  read: never('Says what the user has seen.'),
  seen: never('Says what the user has seen.'),
  react: never("The user's own reaction. An agent has its own tool, `react`, for the message it answers."),
  picture: never('Lets a picture from a stranger\'s site load, which only the user decides. An agent has its own tool, `show_image`.'),
  answer: never("Gives the user's permission."),
  access: never('Decides how freely agents work in a chat, so an agent could give itself more.'),
  'chat-model': never('The user picks which subscription one chat uses up. An agent changes only the model for all chats, with `set_model`.'),
  'browser-control': never("The user's own hand in the agents' browser."),
  'desktop-input': never("The user's own hand on the agents' computer."),
  adopt: never('Moves chats saved on a device by an old version.'),
  update: never('A setting: the version of the server.'),
  download: never('A setting: accounts.'),
  'sign-in': never('A setting: accounts.'),
  'sign-in-state': never('A setting: accounts.'),
  'sign-in-code': never('A setting: accounts.'),
  'file-add': never("The user's side of an agent's private files. An agent has its own tools for its own."),
  'file-remove': never("The user's side of an agent's private files."),
  'file-clear': never("The user's side of an agent's private files."),
  'read-pdf': never('Attaches a PDF to a message of the user. An agent gets it with the message.'),
  'workflow-create': never("The user's own hand. An agent has its own tool, `create_workflow`, which asks the user first."),
  'workflow-edit': never("The user's own hand on the board."),
  'workflow-write': never("The user's own hand in the code. The workflow editor has its own tools for files, and Meld Bot asks it with `request_workflow_edit`."),
  'workflow-retry': never('Starts work in the name of the user.'),
  'workflow-remove': never('Nothing can bring a workflow back.'),
  'workflow-run': never('Starts work in the name of the user. An agent has its own tool, `run_workflow`, for when the user asks it to.'),
  'workflow-stop': never("Stops what the user started. An agent's own run stops together with its reply."),
  'workflow-answer': never('Speaks as the user.'),
  'schedule-save': never("The user's own hand. An agent has its own tool, `schedule_workflow`, for when the user asks it to."),
  'schedule-remove': never("The user's own hand. An agent has its own tool, `schedule_workflow`, for when the user asks it to."),
  'token-save': never('Decides whether the agent may use a private token, and where it goes.'),
  'token-enter': never('Only the user types a private token. An agent has its own tool, `request_token`, which asks for it.'),
  'token-remove': never('A private token cannot be brought back.'),
  'token-reset': never('Deletes all private tokens.'),
  'device-connect': never('Signs in a new device.'),
  'device-pair': never('Creates a code to connect another device.'),
  'device-revoke': never('Only the user manages device access.'),
  'app-key': never('A setting: the key to all connected apps.'),
  'app-search': never('A part of connecting an app.'),
  'app-connect': never("Signs in to the user's app."),
  'app-disconnect': never('A setting: connected apps.'),
  'app-allow': never('Decides whether the agent may use a connected app.'),
  'adapter-save': never('Decides whether the agent may give work to another program, and whether the user is asked.'),
  'adapter-remove': never('A setting: other programs with coding agents.'),
  'adapter-sign-in': never('A setting: other programs with coding agents.'),
  'adapter-finish': never('A setting: other programs with coding agents.'),
  'dictation-save': never('A setting: where the voice of the user is sent, and the key to it.'),
  'dictation-remove': never('A setting: where the voice of the user is sent, and the key to it.'),
  'dictation-models': never('A part of the settings of dictation. It may carry the key to the service.'),
  'speech-save': never('A setting: where the replies are sent to be read aloud, and the key to it.'),
  'speech-remove': never('A setting: where the replies are sent to be read aloud, and the key to it.'),
  'speech-voices': never('A part of the settings of reading aloud. It may carry the key to the service.'),
  'speech-sample': never('A part of the settings of reading aloud. It may carry the key to the service.'),
  'push-save': never('A setting: notifications on a device of the user.'),
  'push-remove': never('A setting: notifications on a device of the user.'),
  transcribe: never('Only the user speaks to the message field.'),
  'dictation-live': never('Only the user speaks to the message field.'),
  speak: never('Only the user listens to messages.'),
}

/** What the interface reads from the server. */
export const READS = {
  info: read('The version, among the settings.'),
  status: read('Instructions and settings, without secrets.'),
  providers: read('Models to choose from.'),
  limits: read('How much of each account is used up.'),
  update: read('The version, among the settings.'),
  events: read('Titles of chats. What was said in them only through `search_chat`.'),
  browser: never('Agents have their own tools for the browser.'),
  desktop: never('Shows everything open on the computer of the agent.'),
  devices: never('Only the user sees connected devices.'),
  files: never('The agent has its own tools for its files.'),
  'thread-notes': never('The agent looks the notes up with `search_chat`.'),
  memory: never('The agent gets its memory with every chat.'),
  pdf: never('An agent gets a PDF with the message it is attached to, not from other chats.'),
  image: never('Pictures stored on the server for messages in chats.'),
  tokens: never('An agent hears only of the tokens it may use. Whether there is a vault is among the settings.'),
  apps: never('An agent hears only of the apps it may use. The names of the connected ones are among the settings.'),
  adapters: never('An agent hears only of the programs it may use.'),
  dictation: never('The address of the service. Whether it is set is among the settings.'),
  speech: never('The address of the service. Whether it is set is among the settings.'),
  'app-logo': never('Only a picture for the page of the connected apps.'),
}

/** What happens on the device alone, without a command. */
export const DEVICE = {
  'open or search chats': never('What is on the screen is up to the user.'),
  'share a chat': never('Copies what was said in a chat out of the app.'),
  'attachments, dictation and longer thinking': never("Part of the user's message."),
  'panels and their width': never('What is on the screen is up to the user.'),
  theme: read('A setting.'),
  language: read('A setting.'),
  lock: read('A setting: the access code.'),
  servers: read('A setting: only that the list exists.'),
  'connect a device': read('A setting: only whether there is an access code.'),
}

export const ACCESS = { ...COMMANDS, ...DEVICE }
