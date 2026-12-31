// Ports: all the core knows about the outside world. The adapters are in providers/, server/ and electron/.

/**
 * A provider settings field. The form, validation and reading from .env all come from this description.
 * @typedef {object} Field
 * @property {string} name
 * @property {string} label
 * @property {'secret' | 'url' | 'text' | 'select'} type `secret` never goes back to the interface
 * @property {boolean} [required]
 * @property {string} [default]
 * @property {string[]} [options] the only values a `select` with a fixed list accepts
 * @property {string} [placeholder]
 * @property {string} [env] name of the environment variable on the server
 * @property {string} [boundTo] for a secret: the field with the address it may be sent to
 */

/**
 * An attachment. For a PDF `data` is its id, and `parts` is what the model gets instead.
 * `shown` is a picture the agent has shown: only its caption, in `name`.
 * @typedef {{name: string, kind: 'image' | 'text' | 'pdf' | 'shown', data: string, parts?: ({text: string} | {image: string})[]}} ChatFile
 */

/**
 * @typedef {object} ChatRequest
 * @property {string} chat chat id, for providers that remember the context; empty means a one-off question
 * @property {{chat: string, agent: string, browser?: false}} [place] the open chat and the agent working in it, also when `chat` is empty; labels the agent's browser for those watching. Without `browser` the agent's computer offers only commands
 * @property {{role: 'user' | 'assistant', text: string, files: ChatFile[]}[]} messages
 * @property {string} [reminder] what the app tells the model now about work elsewhere, only for a provider that `rereads`; for others it is in the note of the last message
 * @property {boolean} think
 * @property {string} profile name of the instruction set, safe as a folder name
 * @property {string} instructions
 * @property {{url: string, list: object[]}} [tools] Meldbot's own tools for this agent (MCP over HTTP) and what they are now; the user has nothing to allow in them
 * @property {(action: {id: string, kind?: string, detail?: string, state: 'working' | 'done' | 'failed'}) => void} [onAction] what the agent is doing right now
 * @property {(picture: {name: string, data: Uint8Array}) => void} [onPicture] a picture the program made or sent for the user; `name` says what it shows
 * @property {boolean} [quiet] a background request nobody watches: no search, commands, computer or permission requests
 * @property {(used: number, limit: number, exact?: string, window?: number) => void} [onContext] State of the context after the last call, and the exact model when the chosen one is only an alias. `limit` is where the program compacts the context by itself, and `window` how much the model could hold.
 * @property {(spent: import('../src/types.ts').Spent) => void} [onUsage] What the whole reply used up, all calls of the model together; not every provider knows it.
 */

/**
 * The model provider port. A new subscription is one such object added to the list
 * in providers/accounts.js.
 * @typedef {object} Provider
 * @property {string} id
 * @property {string} label
 * @property {Field[]} fields
 * @property {boolean} [rereads] gets the whole chat anew with each message, so its beginning should stay the same
 * @property {string} [via] the program holding the user's account, e.g. Codex; missing means a provider that uses a key
 * @property {string} [login] the sign-in command of that program
 * @property {string} [install] its installation page
 * @property {() => Promise<void>} [download] downloads that program when the user picks it in the app
 * @property {{ start(): Promise<{ url: string, code: string | null }>, state(): string, enter(code: unknown): Promise<void> }} [signIn] signing in inside the app
 * @property {string} [note] a hint below the form
 * @property {{label: string, url: string}} [link]
 * @property {() => Promise<{plan?: string, fields: Record<string, {value: string, options: {value: string, name: string}[]}>}>} [describe]
 *   data known only after connecting, e.g. the model list; ChatError 'missing' means no program, 'setup' not signed in
 * @property {() => Promise<import('../src/types.ts').Quota>} [limits]
 * @property {(request: ChatRequest, config: Record<string, string>, signal: AbortSignal) => Promise<Reply>} reply
 *   the end of iteration is a complete reply, anything else is a ChatError
 */

/**
 * A reply in progress. A provider that can take a message midway has `steer` and yields `steered`
 * at the point from which it takes it into account. Without that event the follow-up goes back to the user as the next question.
 * Providers without `steer` are interrupted and asked again by the core.
 * @typedef {AsyncIterable<string | Step | Steered> & {steer?: (message: Note) => void}} Reply
 */

/** A message added during a reply. @typedef {ChatRequest['messages'][number] & {id: string}} Note */
/** The text since the last event was a progress note, not the reply. @typedef {{step: true}} Step */
/** From here on the reply takes the follow-up into account. @typedef {{steered: string}} Steered */

/**
 * A piece of the reply for the interface; `notes` are the agent's progress notes.
 * @typedef {string | Step | Steered | {team: {agent: string, label: string, provider: string, model: string, task: string, state: 'working' | 'done' | 'failed', notes: string[], text?: string}[]} | Shown} Part
 */

/** A picture from an agent, in place of `was` if given. @typedef {{picture: import('../src/types.ts').Attachment, was?: import('../src/types.ts').Attachment}} Shown */

/**
 * @typedef {object} SavedSettings
 * @property {string} [provider] the default account
 * @property {number} [rev] grows with every account change; agents have their own
 * @property {Record<string, Record<string, string>>} values
 * @property {Record<string, {provider: string, model: string, think: boolean, notes: string, skills?: import('./skills.js').Skill[], rev?: number, custom?: {name: string, role: string, shape: string, color: string}}>} [agents] agent settings; those created by the user have `custom`
 * @property {{notes: string, skills: import('./skills.js').Skill[], rev: number}} [shared] instructions and skills of all agents
 */

/**
 * The settings storage port. Without `save` the settings are read-only.
 * @typedef {object} Settings
 * @property {() => SavedSettings} load
 * @property {(next: SavedSettings) => void} [save]
 */

/**
 * The shared server's persistent storage port. `rev` grows with every change to any chat, so a device only asks for newer ones.
 * @typedef {object} Store
 * @property {string} id identifies the database; a different database has a different id
 * @property {() => ChatRow[]} readChats
 * @property {(row: ChatRow) => void} writeChat
 * @property {(name: string) => any} readDoc `undefined` when nothing was saved
 * @property {(name: string, data: any) => void} writeDoc
 * @property {(paper: {id: string, at: number, card: PdfCard, reading: Reading, data: Uint8Array}) => void} addPaper keeps a PDF
 * @property {(id: string) => PdfCard | undefined} readCard
 * @property {(id: string) => Reading | undefined} readReading
 * @property {(id: string) => Uint8Array | undefined} readPaper the original file
 * @property {() => {id: string, at: number}[]} listPapers
 * @property {(id: string) => void} removePaper
 * @property {() => void} close
 */

/**
 * `removed` is the time of deletion. The content itself goes later, so that it can still be restored.
 * @typedef {{id: string, rev: number, removed: number | null, chat: import('../src/types.ts').Chat | null}} ChatRow
 */

/**
 * The port that gives agents Meldbot's own tools. `key` says whose they are; the same key keeps its address between replies,
 * unless it has not been used for long. With `once` the address ends with the reply.
 * What `call` throws goes to the agent as the tool's error.
 * @typedef {object} Tools
 * @property {(key: string, desk: {list: object[], call(name: string, input: object, stop: AbortSignal): Promise<string | {image: {type: string, data: Uint8Array}} | {parts: ({text: string} | {image: {type: string, data: Uint8Array}})[]}>}, options?: {once?: boolean}) => Promise<{url: string, close(): void}>} open
 */

/** A file of an agent. `by` is who saved it last. @typedef {{id: string, name: string, size: number, kind: 'text' | 'image', type: string, at: number, by: 'agent' | 'user'}} FileEntry */

/**
 * The storage of the agents' files. Programs of agents may be able to read the whole disk, so what lies on it must be of no use to them.
 * `state` is `off` when that cannot be ensured, and `sealed` when the files are there but cannot be opened; the rest then throws, except `holds`.
 * @typedef {object} Shelf
 * @property {() => 'on' | 'off' | 'sealed'} state
 * @property {(agent: string) => FileEntry[]} list
 * @property {(agent: string, id: string) => Uint8Array} read
 * @property {(agent: string, entry: FileEntry, data: Uint8Array) => void} put replaces the entry with the same id
 * @property {(agent: string, ids: string[]) => void} remove
 * @property {(agent: string) => boolean} holds whether the agent has any files
 */

/** A token an agent may use, as the agent sees it. `reveal` lets it read the text too. @typedef {{kind?: 'password', name: string, about: string, hosts: string[], reveal: boolean}} HeldToken */
/** Who asks for a token: always from the server, never from the agent. `asker` is another agent it works for. @typedef {{agent: string, asker?: string, token: string}} Claim */

/**
 * The vault with the user's private tokens. It checks every permission itself, keeps a log and never gives a saved token back to the user.
 * What it refuses to an agent is a ChatError 'forbidden'. Any method may also return a promise.
 * @typedef {object} TokenVault
 * @property {() => import('../src/types.ts').Tokens} show everything but the tokens themselves
 * @property {(token: object) => import('../src/types.ts').Tokens} save adds a token or, with `id`, changes one; a missing `value` stays as it was
 * @property {(token: {id: string, rev: number}) => import('../src/types.ts').Tokens} remove
 * @property {() => import('../src/types.ts').Tokens} reset deletes tokens that can no longer be opened
 * @property {(who: {agent: string}) => HeldToken[]} held
 * @property {(request: Claim & {url: string, method?: string, headers?: object, body?: string}, signal?: AbortSignal) => {status: number, headers: Record<string, string>, text: string}} use sends a request with the token
 * @property {(claim: Claim) => {value: string}} reveal
 * @property {(claim: Claim & {file: string}) => {value: string}} unlock a password to files, for the server's own reader and never for an agent
 */

/** A connected app, as the agents that may use it see it. @typedef {{id: string, name: string}} HeldApp */

/**
 * The user's apps connected through Composio. It holds the key, checks every permission itself and keeps a log.
 * An action is first prepared and then run: what `prepare` returned is what `run` sends, once. Any method may also return a promise.
 * @typedef {object} AppStore
 * @property {() => import('../src/types.ts').Apps} show everything but the key
 * @property {() => string[]} names
 * @property {(change: {key: string}) => import('../src/types.ts').Apps} key saves the key once Composio has accepted it; an empty one forgets it
 * @property {(what: {query: string}) => {apps: import('../src/types.ts').FoundApp[]}} search
 * @property {(what: {app: string}) => {url: string}} connect the page where the user signs in
 * @property {(what: {app: string}) => import('../src/types.ts').Apps} disconnect
 * @property {(change: {app: string, agent?: string, on?: boolean, label?: string}) => import('../src/types.ts').Apps} allow
 * @property {(who: {agent: string}) => HeldApp[]} held
 * @property {(what: {agent: string, app: string, query: string}, signal?: AbortSignal) => {actions: object[], more: boolean}} find
 * @property {(what: {agent: string, asker?: string, app: string, action: string, input: object}, signal?: AbortSignal) => {ticket: string, name: string, account: string, action: string, title: string, changes: boolean, input: object}} prepare
 *   `changes` means that the user has to agree first
 * @property {(what: {ticket: string, agent: string}) => object} drop
 * @property {(what: {ticket: string, agent: string}, signal?: AbortSignal) => {ok: boolean, text: string, cut?: number}} run
 */

/** Another program with coding agents, as the agents that may use it see it. `asks` means that the user agrees to each task, `files` that files can go along. @typedef {{id: string, name: string, kind: string, asks: boolean, files?: boolean}} HeldAdapter */
/** A file for a coding agent; `type` is its MIME type. @typedef {{name: string, type: string, data: Uint8Array}} SentFile */

/**
 * What every program with coding agents looks like from here, e.g. T3 Code. A place is a project, a task is one conversation with a coding agent
 * and a run is one of its answers. An error with the code `not-found` means the task is gone; after any other one it is asked again.
 * @typedef {'idle' | 'working' | 'waiting' | 'done' | 'failed' | 'stopped' | 'archived'} TaskState `waiting` is for the user, on the other side
 * @typedef {object} Worker
 * @property {(signal?: AbortSignal) => Promise<{places: {id: string, name: string, path?: string}[], models: {id: string, name: string, efforts?: string[], effort?: string}[]}>} places `efforts` are the levels of thinking a model has, and `effort` its default
 * @property {(what: {place?: string}, signal?: AbortSignal) => Promise<{id: string, title: string, place: string, state: TaskState, model?: string, archived?: boolean}[]>} tasks the latest first
 * @property {(what: {place: string, title: string, text: string, model?: string, effort?: string, base?: string, files?: SentFile[], request: string}, signal?: AbortSignal) => Promise<{task: string, run?: string}>} start
 *   `base` is the branch of a separate copy, and the same `request` never starts a second task
 * @property {(what: {task: string, run?: string, after?: string, effort?: boolean}, signal?: AbortSignal) => Promise<{title: string, state: TaskState, model?: string, efforts?: string[], effort?: string, branch?: string, goesOn?: boolean, latest?: string, later?: string[], status?: import('./task-status.js').TaskStatus, messages: {from: 'user' | 'agent', text: string}[]}>} read
 *   `goesOn` when it will continue by itself although its answer has ended, and `latest` is its latest run; `later` are the runs that came after `after`, the oldest first; `efforts` and the current `effort` come only when asked for with `effort`
 * @property {(what: {task: string, text: string, effort?: string, files?: SentFile[], request: string}, signal?: AbortSignal) => Promise<{task: string, run?: string}>} send `effort` stays for later messages and does not change an answer already being written
 * @property {(what: {task: string, run?: string}, signal?: AbortSignal) => Promise<{state: TaskState, status?: import('./task-status.js').TaskStatus}>} wait gives up after a while with `working`
 * @property {(what: {task: string}, signal?: AbortSignal) => Promise<void>} stop
 * @property {(what: {task: string, going: boolean}, signal?: AbortSignal) => Promise<void>} [archive] puts the task away without deleting it; only when `going` may it stop work that has not ended
 */

/**
 * One kind of such a program. A new one needs only this. `begin` returns the page where the user agrees and what `finish` needs later.
 * @typedef {object} AdapterKind
 * @property {string} id
 * @property {string} name
 * @property {string} about
 * @property {string} example of an address
 * @property {boolean} [files] whether `start` and `send` take files
 * @property {(address: string) => Promise<{url: string, pending: object}>} begin
 * @property {(pending: object, answer: string) => Promise<{access: object, until?: number}>} finish
 * @property {(access: object) => Promise<void>} [end] gives the access back
 * @property {(address: string, access: object) => Worker} open
 */

/**
 * The connected programs. The access to them never leaves this port.
 * @typedef {object} Adapters
 * @property {(agent: string) => HeldAdapter[]} held
 * @property {(id: string) => HeldAdapter & {kindId?: string} | undefined} find
 * @property {(id: string) => Worker} worker
 */

/**
 * The port that brings the pictures agents show.
 * @typedef {object} Pictures
 * @property {boolean} free whether one from the web loads at once; otherwise the user decides
 * @property {(url: URL, signal?: AbortSignal) => Promise<Uint8Array>} load
 * @property {PictureShelf[]} shelves where agents have pictures of their own
 */

/**
 * `about` completes the sentence "a picture you have: ..." for the agent. `open` returns null for a file that is not here.
 * @typedef {{about: string, open(agent: string, file: string, signal: AbortSignal): Promise<Uint8Array | null | undefined>}} PictureShelf
 */

/**
 * The API key vault port. Without it keys can be neither read nor saved.
 * @typedef {{kind: string, seal: (text: string) => string, open: (sealed: string) => string}} Vault
 */

/**
 * What is in a PDF. `sheets` are its first pages; `image` is a page's picture as a data URL when its text says little,
 * and `missed` means that something from the page is not here.
 * @typedef {{pages: number, sheets: {text: string, image?: string, missed?: boolean}[]}} Reading
 */
/** What the screen shows about a PDF; `missed` are the pages agents do not see. @typedef {{pages: number, missed?: string}} PdfCard */

/**
 * The PDF reading port. A file that cannot be read is a ChatError: 'locked' when it needs a password, 'wrong-password'
 * when this one does not open it. The password must stay in the reader.
 * @typedef {{read: (bytes: Uint8Array, password?: string) => Promise<Reading>}} PdfReader
 */

/** An error the user can understand. */
export class ChatError extends Error {
  /**
   * @param {'setup' | 'missing' | 'limit' | 'network' | 'model' | 'invalid' | 'not-found' | 'conflict' | 'forbidden' | 'locked' | 'wrong-password'} code
   * @param {string} message
   */
  constructor(code, message) {
    super(message)
    this.code = code
  }
}
