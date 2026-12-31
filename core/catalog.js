// The settings of the app, as the agent may describe them to the user. It only reads this: nothing here can change a setting.

const ON_DEVICE = 'kept on each device, so you cannot see it'
const isSet = (value) => (value ? 'set' : 'not set')

/**
 * Settings that are always there. `where` is the way to it in the words of the interface; a test checks that they exist
 * and that no page of the settings is missing here.
 * @type {{name: string, does: string, where: string[], value: (state: {status: object, facts: Facts}) => string}[]}
 * @typedef {{version?: string, updates?: boolean, code?: boolean, computer?: boolean, dictation?: boolean, speech?: boolean, vault?: 'apart' | 'here' | 'off', files?: boolean, apps?: string[]}} Facts what the server knows about itself
 */
const FIXED = [
  { name: 'Theme', does: 'A light or dark look, or the same as the system.', where: ['User settings', 'Theme'], value: () => ON_DEVICE },
  { name: 'Language', does: 'The language of the interface: English, Polish or the same as the system.', where: ['User settings', 'Language'], value: () => ON_DEVICE },
  { name: 'Technical actions', does: 'Whether chats on this device also show commands, searches, files and other steps of the work. Off by default; changes always show.', where: ['User settings', 'Show technical actions'], value: () => ON_DEVICE },
  { name: 'Notifications', does: 'Tells the user on this device about a reply they have not seen, a question and a request that waits for them. Off by default.', where: ['User settings', 'Notifications'], value: () => ON_DEVICE },
  { name: 'Which notifications', does: 'Important (the default) leaves out replies you mark as not worth a notification; questions, requests and errors always arrive. All tells about every reply. Shown when notifications are on.', where: ['User settings', 'Which notifications'], value: () => ON_DEVICE },
  { name: 'Lock', does: 'Forgets the access code on this device, so it has to be typed again.', where: ['User settings', 'Lock on this device'], value: () => ON_DEVICE },
  { name: 'Servers', does: 'The servers this app connects to: adding one, switching and removing. Only in the desktop app and on the phone.', where: ['Servers'], value: () => ON_DEVICE },
  {
    name: 'Version and updates', does: 'Shows the version of the server and installs a newer one.', where: ['Server settings', 'General', 'Updates'],
    value: ({ facts }) => `version ${facts.version ?? 'unknown'}; ${facts.updates ? 'can be updated in the app' : 'this server is not updated from the app'}`,
  },
  {
    name: 'Access code and devices', does: 'Connects a phone or another computer with a QR code. Whoever has the code can read all chats.',
    where: ['Server settings', 'Devices', 'Connect a device'], value: ({ facts }) => `access code: ${isSet(facts.code)}`,
  },
  {
    name: 'Vault', does: 'Private tokens, where each may be sent, passwords to locked files and whether you may use each. Only the user sees the list.', where: ['Server settings', 'Vault'],
    value: ({ facts }) => ({ apart: 'on, in a place you cannot get into', here: 'on, in the app on this computer' })[facts.vault] ?? 'off, because this server has no safe place for tokens',
  },
  {
    name: 'Connected apps', does: "The user's other apps, e.g. Gmail, connected through Composio, and whether you may use each. Only the user connects them.", where: ['Server settings', 'Connected apps'],
    value: ({ facts }) => (facts.apps ? `connected: ${facts.apps.join(', ') || 'none'}` : 'off or not responding'),
  },
  {
    name: 'Dictation', does: 'The speech recognition service that turns the voice of the user into text in the message field: its address, API key, model and language.', where: ['Server settings', 'Dictation'],
    value: ({ facts }) => `service: ${isSet(facts.dictation)}`,
  },
  {
    name: 'Reading aloud', does: 'The speech service behind the speaker button that reads messages aloud: its address, API key, model and voice. Without it the device reads with its own voice.', where: ['Server settings', 'Reading aloud'],
    value: ({ facts }) => `service: ${isSet(facts.speech)}`,
  },
  {
    name: 'Instructions and skills', does: 'What you keep to in every chat. Not locked: read them with read_app and change them with change_app.',
    where: ['Meld Bot', 'Instructions'],
    value: ({ status: { shared } }) => `instructions: ${isSet(shared.notes)}; skills: ${shared.skills.length}`,
  },
  {
    name: 'Memory', does: 'What you remember of the user from all chats. You keep it up to date by yourself, and the user can read and correct it.',
    where: ['Meld Bot', 'Memory'], value: ({ facts }) => (facts.files ? 'on' : 'off, because this server has no safe place for it'),
  },
  {
    name: 'Model in a chat', does: 'The user can give one chat an account, a model and an effort of its own, below its message field. Other chats, workflows and new threads keep to those of Meld Bot. Only the user chooses it.',
    where: ['Model in this chat'], value: () => 'set for each chat; without it the model of Meld Bot answers',
  },
  {
    name: 'Workflow editor', does: 'The model that builds and changes workflows: for the user in the chat beside a board, and for you when you ask it. Only the user chooses it.',
    where: ['Workflows', 'Chat beside the board', 'Pick a model'],
    value: ({ status: { editor, providers } }) => (editor ? `${providers.find(({ id }) => id === editor.provider)?.label ?? 'no account'}, model: ${editor.model || 'default'}` : 'this server has no workflows'),
  },
  {
    name: 'Workflow schedule', does: 'Runs a workflow by itself, every hour or at a set time on chosen days. The user sets it on the board of each workflow, or asks you, and you have the tool schedule_workflow, which can also send the results to another chat or thread.',
    where: ['Workflows', 'Schedule'],
    value: () => 'set separately for each workflow',
  },
  {
    name: 'Permissions in a chat', does: 'The user picks a mode for each chat below its message field. Ask about everything: each action that changes something or reaches outside waits for a yes. Usual permissions, the default: only risky steps wait. Full access: nothing waits. The request shows above the message field. You cannot change the mode or answer a request, and work in the background that gets no answer in 15 minutes takes it as a no. Steps of workflows always have the usual permissions.',
    where: ['Permissions in this chat'], when: ({ computer }) => !computer,
    value: () => 'set for each chat; usually you ask before each command and file change, except what the rules of the program allow',
  },
  {
    name: 'Permissions', does: 'On this server you have a computer of your own and never ask before what you do on it or in Meldbot. Only what reaches the user\'s accounts and computers elsewhere waits for a yes: changes in connected apps, and tasks for other programs unless the user turned the question off there. Private tokens go only to the addresses the user set.',
    where: ['Connections'], when: ({ computer }) => Boolean(computer),
    value: () => 'the same for all chats',
  },
]

/** Whether the account can be used at all; a provider with missing fields cannot. */
export const isFilled = ({ fields }) => fields.every(({ required, filled }) => !required || filled)

/** A value the user may see on the screen. Of a key or an address, only whether it is there. */
const show = ({ type, filled, value }) => (['text', 'select'].includes(type) ? value || 'default' : isSet(filled))

/**
 * @param {object} state
 * @param {ReturnType<ReturnType<import('./chat.js').createChat>['status']>} state.status
 * @param {Facts} state.facts
 * @param {Record<string, string>} state.accounts by provider: whether it is signed in
 */
export function describeSettings({ status, facts, accounts }) {
  const users = (id) => Object.entries({ ...status.agents, ...(status.editor && { 'workflow editor': status.editor }) }).filter(([, { provider }]) => provider === id).map(([id]) => (id === 'meldbot' ? 'Meld Bot' : id))
  return [
    ...FIXED.filter(({ when }) => !when || when(facts)).map(({ value, when: _, ...rest }) => ({ ...rest, value: value({ status, facts }) })),
    {
      name: 'Default account', does: 'Answers as long as no model has been picked for Meld Bot. The first one that works.',
      where: ['Server settings', 'Accounts'], value: status.providers.find(({ id }) => id === status.provider)?.label ?? 'none',
    },
    ...status.providers.map((provider) => ({
      name: `Account: ${provider.label}`,
      does: "Signing in to a subscription or saving a key. Replies use up this account's limits.",
      where: ['Server settings', 'Accounts'],
      value: [
        accounts[provider.id],
        ...provider.fields.map((field) => `${field.label}: ${show(field)}`),
        `used by: ${users(provider.id).join(', ') || 'nobody'}`,
      ].filter(Boolean).join('; '),
    })),
  ]
}
