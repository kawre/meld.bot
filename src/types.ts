import type { LanguageChoice } from './i18n/index.ts'
import type { TaskStatus } from '../core/task-status.js'

export type Attachment = {
  name: string
  kind: 'image' | 'text' | 'pdf'
  /** An image as a data URL, the content of a text file, or the id of a PDF kept on the server; empty while it is being read. */
  data: string
  pending?: true
  image?: string
  /** Size of a picture from an agent, so that its place is kept before it is drawn. */
  width?: number
  height?: number
  /**
   * A picture from an agent that is not here yet; `data` is empty then. It is on its way, waits for the user's tap or did not load.
   * Only the server may use the address: a device loading it would show itself to a stranger's server.
   */
  state?: 'loading' | 'waiting' | 'failed' | 'removed'
  url?: string
  /** How many pages a PDF has. */
  pages?: number
  /** Pages of a PDF that agents do not see, or not whole, e.g. "501-700". */
  missed?: string
}

export type Message = {
  id: string
  role: 'user' | 'assistant'
  text: string
  /** Time of sending; missing in chats from the first versions. */
  at?: number
  /** Who wrote it instead of the user: the workflow editor, `news` or `thread`, an outcome brought from a side thread. */
  by?: import('./lib/agents').AgentId
  /** The side thread the outcome came from, or the chat the agent passed this matter from. */
  thread?: string
  strict?: boolean
  files?: Attachment[]
  /** Delivery state of the user's message. Older chats have no receipts. */
  delivery?: 'received' | 'failed' | 'cancelled'
  /** A progress note that something else followed. */
  step?: boolean
  /** Who worked on this reply back when there were several agents. Does not go to the model. */
  team?: Member[]
  deeds?: Deed[]
  context?: MessageContext
  spent?: Spent
  /** Notice of a failed reply; does not go to the model. */
  error?: string
  /** A key or sign-in was missing, so only changing the settings will help. */
  refused?: boolean
  /** One emoji from the user, under `user`, and one from each agent, under its id. */
  reactions?: Record<string, string>
  /** The user's reaction the model already knows about. */
  heard?: string
  /** What the app told the model beside these words; the chat does not show it. */
  note?: string
  choice?: Choice
}

export type ContextParts = {
  instructions: number
  history: number
  attachments: number
  tools: number
  summary?: number
}

export type MessageContext = {
  provider: string
  model: string
  used: number
  limit: number
  exact?: string
  window?: number
  parts?: ContextParts
  compacted?: number
}

export type Spent = { calls: number; input: number; saved: number; reused: number; output: number }

export type Choice = {
  question: string
  kind: 'one' | 'many' | 'confirm'
  options: { label: string; description?: string; recommended?: true }[]
  other?: true
  answer?: ChoiceAnswer & { message: string }
  closed?: true
}
export type ChoiceAnswer = { picked: number[]; other?: string }

export type Member = {
  agent: import('./lib/agents').AgentId
  provider: string
  model: string
  /** Account name. */
  label: string
  task: string
  /** The agent who asked for it; missing when the lead handed out the work. */
  from?: import('./lib/agents').AgentId
  state: 'working' | 'done' | 'failed'
  /** Progress notes; missing in older chats. */
  notes?: string[]
  /** The result or the reason for failure. */
  text?: string
}

/**
 * A reply in progress. `tail` is everything after the question: progress notes, the team, the reply
 * and the user's follow-ups. A follow-up without `delivery` waits for the agent to take it into account.
 */
export type Turn = { accepted: boolean; tail: Message[]; /** A message is being written; it joins the tail once it is whole. */ writing?: boolean; /** What the agents did and are doing in this reply. Older servers do not send it. */ actions?: Action[]; /** How the agents feel right now, by agent. */ feelings?: Record<string, Feeling>; /** A few words from the agents about the step they are on, by agent. */ doing?: Record<string, string> }

/** `kind` is open, like that of an action: a look draws one it does not know as usual work. */
export type Feeling = { kind: string; /** When it was shown, so that the same one again is a new one. */ at: number }

/**
 * One thing an agent does: a search, a command, waiting for someone. `kind` is open, because a newer server may know more of them;
 * `src/lib/activity.ts` says how each looks.
 */
export type Action = {
  id: string
  agent: import('./lib/agents').AgentId
  kind: string
  detail: string
  state: 'working' | 'done' | 'failed'
  /** The agent being waited for. */
  target?: import('./lib/agents').AgentId
  /** When it began. */
  at: number
}

export type Access = 'ask' | 'normal' | 'full'

export type Deed = {
  id: string
  agent: import('./lib/agents').AgentId
  kind: string
  detail: string
  state: 'waiting' | 'working' | 'done' | 'failed' | 'refused'
  target?: import('./lib/agents').AgentId
  at: number
  ended?: number
  input?: string
  result?: string
  cut?: boolean
  /** The thread it has opened. */
  thread?: string
}

/** Instructions for a particular task. `about` says when to use them. */
export type Skill = { id: string; name: string; about: string; text: string }
/** The agent's instructions and skills. */
export type Shared = { notes: string; skills: Skill[]; rev: number }

/** What the agent remembers across all chats. `on` is false where nothing can be remembered. */
export type Memory = { text: string; limit: number; on: boolean; /** Older servers do not send them. */ facts?: Fact[] }
export type Fact = { text: string; under: string; from: { chat: string; message?: string; at?: number }[] }
export type ThreadNotes = { gist: string; text: string; made: boolean; on: boolean; limits: { gist: number; text: number } }

/** A file the agent keeps. `by` is who saved it last. */
export type AgentFile = { id: string; name: string; size: number; kind: 'text' | 'image'; type: string; at: number; by: 'agent' | 'user' }
/** A private token in the vault, without its text. `hosts` are the only places it can be sent to; `reveal` lets agents read it. */
export type Token = { id: string; kind?: 'password'; name: string; about: string; hosts: string[]; header: string; agents: string[]; reveal: boolean; at: number }
/** An agent used a token or tried to. `asker` is the agent it was working for. */
export type TokenUse = { at: number; agent: string; asker?: string; token: string; kind: 'request' | 'reveal' | 'unlock'; host?: string; allowed: boolean }
/** `sealed` means that the saved tokens cannot be opened, because their key is gone. The newest use is first. */
export type Tokens = { state: 'on' | 'sealed'; rev: number; tokens: Token[]; log: TokenUse[] }

/** A kind of program with coding agents that can be connected. */
export type AdapterKind = { id: string; name: string; about: string; example: string }
/** A connected program. `asks` means that the user agrees to each task, and `until` is when the sign-in ends. */
export type Adapter = { id: string; kind: string; name: string; address: string; agents: string[]; asks: boolean; state: 'new' | 'on' | 'expired'; until?: number }
/** A task going on in such a program, started in `chat`. `number` is what the user and agents call it by. `waiting` is for the user, in that program. */
export type AdapterTask = { id: string; chat: string; number?: number; title: string; program: string; kind?: string; waiting: boolean; status?: TaskStatus }
export type TaskReference = {
  number: number; title: string; program: string; kind?: string; project?: string; model?: string; chats: string[]
  state: 'idle' | 'working' | 'waiting' | 'done' | 'failed' | 'stopped' | 'archived' | 'unknown'
}
export type DictationModel = { id: string; live: boolean; languages?: string[] }
export type LiveSpeech = { live: boolean; text?: string }
export type Dictation = { url: string; model: string; language: string; key: boolean }
export type Voices = { voices: { id: string; name: string }[]; models: string[] }
/** `shared` is the address next to the one of dictation, used when `url` is empty. */
export type SpeechSettings = { on: boolean; shared: string; url: string; model: string; voice: string; key: boolean }
export type Adapters = { kinds: AdapterKind[]; adapters: Adapter[] }

/** An app of the user connected through Composio. `waiting` is for the user to sign in, and `unknown` means that Composio did not answer. `label` is the user's own note about which account it is. */
export type App = { id: string; name: string; label: string; agents: string[]; state: 'on' | 'waiting' | 'expired' | 'failed' | 'unknown' }
export type FoundApp = { id: string; name: string; about: string }
/** An agent used an app or tried to. `running` stays when nobody knows how it ended. */
export type AppUse = { at: number; agent: string; asker?: string; app: string; action: string; kind?: 'read' | 'change'; outcome: 'running' | 'done' | 'failed' | 'refused' }
/** `problem` says why the state of the apps could not be checked. The newest use is first. */
export type Apps = { state: 'on' | 'sealed'; key: boolean; problem?: string; apps: App[]; log: AppUse[] }

/**
 * One thing that will be different in the app: `value` only says what it is about, `before` alone disappears and `after` alone is new.
 * `label` is a text of the interface.
 */
export type Change = { label: string; value?: string; before?: string | boolean; after?: string | boolean }
/**
 * An agent asks for permission for a command or, with `changes`, for a change in the app itself.
 * With `once` it cannot be allowed until the reply ends.
 */
export type Ask = { id: string; title: string; detail: string; once?: boolean; changes?: Change[]; note?: string; until?: number; chat?: string; run?: string; secret?: boolean; password?: boolean }
export type Notice = { face?: import('./skin/contract').Appearance | import('./skin/contract').Mark; kind: 'reply' | 'failed' | 'question' | 'permission' | 'token'; title: string; chat?: string; text?: string; quiet?: boolean; again?: boolean }
export type FlowJob = { chat: string; workflow: string; run?: string }
/** `once` allows this one, `all` every one until the reply ends. */
export type Answer = 'once' | 'all' | false

/**
 * A change on the shared server. The first after connecting has `store` and contains everything the device lacks;
 * with `full` it replaces the device's whole memory. Chats and replies carry only the ending from position `from`.
 */
export type HubEvent = {
  store?: string
  full?: boolean
  seq: number
  chats?: (Chat & { from?: number })[]
  removed?: string[]
  /** `more` is text appended to the last message; null is the end of the reply. */
  turns?: Record<string, ({ accepted: boolean; actions?: Action[]; feelings?: Turn['feelings']; doing?: Turn['doing']; writing?: boolean } & ({ from: number; tail: Message[] } | { more: string })) | null>
  asks?: Ask[]
  notice?: Notice
  /** Workflows and runs that have changed, or all of them in the first event. Older servers do not send them. */
  workflows?: Workflow[]
  removedWorkflows?: string[]
  runs?: FlowRun[]
  jobs?: FlowJob[]
  schedules?: Schedule[]
  /** All tasks going on in other programs. Older servers do not send them. */
  tasks?: AdapterTask[]
  references?: TaskReference[]
  /** Every single change of a board since the last event, by workflow. Only for showing them one by one. */
  edits?: Record<string, FlowEdit[]>
  /** Files of the agents for whom something has changed; null when they cannot be read. */
  files?: Record<string, AgentFile[] | null>
  /** Agents or accounts have changed: the state must be fetched. */
  status?: true
}

/** One thing an agent did in the browser. `tool` is the name of the browser tool, `detail` what it was about. */
export type BrowserStep = { id: number; tool: string; detail: string; state: 'working' | 'done' | 'failed' }
/** What an agent has open in the browser; empty `url` means the tab is gone. */
export type BrowserScreen = {
  agent: string; title: string; url: string; steps: BrowserStep[]
  challenge?: 'checking' | 'needs-user' | 'blocked'
  control?: string
}
/**
 * The agents' browser in one chat. `agent` is whose picture it is; `image` is a JPEG in base64,
 * null when there is nothing to show, and missing when nothing changed.
 */
export type BrowserEvent = { agent: string | null; screens: BrowserScreen[]; image?: string | null }

export type DesktopEvent = { holder: string | null; image?: string }
export type DesktopInput =
  | { action: 'take' | 'keep' | 'release' }
  | { action: 'move'; x: number; y: number }
  | { action: 'click'; x: number; y: number; button?: 'left' | 'middle' | 'right' }
  | { action: 'drag'; x: number; y: number; toX: number; toY: number }
  | { action: 'scroll'; x: number; y: number; steps: number }
  | { action: 'type'; text: string }
  | { action: 'key'; key: string; with?: ('ctrl' | 'alt' | 'shift')[] }

export type Chat = {
  agent?: import('./lib/agents').AgentId
  id: string
  title: string
  /** The one chat that is always there; all others are side threads. */
  main?: boolean
  /** What this thread was opened from. `text` is all that went along. */
  origin?: { chat: string; message?: string; text?: string }
  archived?: boolean
  /** The name of the agent it was with, back when there were several. */
  former?: string
  /** How the user recognizes a thread everywhere: an icon and a colour from `core/marks.js`. */
  icon?: string
  color?: string
  /** What a thread is always for; the agent gets it with every message. */
  goal?: string
  /** The thread it hangs under in the tree; without one it is right under the main chat. */
  parent?: string
  /** Its place on the list, in the order the user chose. */
  place?: number
  /** The user gave the title, so the agent leaves it alone. */
  named?: boolean
  renamed?: { from: string; at: number }
  local?: boolean
  updatedAt: number
  /** The reply arrived while another chat was open. */
  unread?: boolean
  unreadFrom?: string
  /** The workflow this chat stands beside; such a chat is not on the list of chats. */
  workflow?: string
  /** What the agent thinks the user may want to write next. */
  next?: string
  access?: Access
  job?: ChatJob
  filled?: number
  messages: Message[]
}

export type ChatJob = { provider: string; model: string; effort?: string }

/** What the user decides about a thread: before it begins or at any time later. */
export type ThreadLook = Partial<Pick<Chat, 'title' | 'icon' | 'color' | 'goal' | 'local'>>

export type StepKind = 'start' | 'agent' | 'script' | 'check' | 'ask' | 'end'
export type FlowStep = {
  /** Short, unique in the workflow. */
  id: string
  kind: StepKind
  /** At most 40 characters. */
  title: string
  /** agent: what to do. script: the command to run. check: a yes/no question about the work so far. ask: what to ask the user. start: what the user should give. end: how to present the result. */
  text: string
  job?: ChatJob
  /** The top left corner on the board: whole numbers, multiples of 8. */
  x: number
  y: number
}
/** `when` only on links that leave a check. */
export type FlowLink = { from: string; to: string; when?: 'yes' | 'no' }
/** A pipeline of steps on a board. `rev` grows by one with every operation; `chat` is the chat beside the board. */
export type Workflow = { id: string; name: string; steps: FlowStep[]; links: FlowLink[]; rev: number; updatedAt: number; chat: string; files: Record<string, string>; code: Record<string, StepCode>; error?: CodeError }
export type StepCode = { line?: number; last?: number; takes?: string[]; retries?: number; minutes?: number; each?: string; returns?: unknown }
export type CodeError = { path: string; text: string; line?: number }

/** Removing a step also removes its links. */
export type FlowOp =
  | { op: 'add'; step: FlowStep }
  | { op: 'change'; id: string; change: Partial<Pick<FlowStep, 'title' | 'text' | 'kind'>> }
  | { op: 'assign'; id: string; job: ChatJob | null }
  | { op: 'move'; id: string; x: number; y: number }
  | { op: 'remove'; id: string }
  | { op: 'link'; link: FlowLink }
  | { op: 'unlink'; from: string; to: string; when?: 'yes' | 'no' }
  | { op: 'rename'; name: string }
  | { op: 'write'; path: string; text: string | null; code?: Record<string, StepCode>; error?: CodeError }
/** One change on the board, in the order it happened. `rev` is the version it made, `by` is 'user' or the agent's id. */
export type FlowEdit = { rev: number; by: string; op: FlowOp }

export type StepRun = {
  state: 'waiting' | 'working' | 'asking' | 'done' | 'skipped' | 'failed'
  /** The result, or the user's answer. */
  text?: string
  /** Which way a check went. */
  answer?: 'yes' | 'no'
  json?: boolean
  /** What it printed, and where it failed. */
  log?: string
  startedAt?: number
  endedAt?: number
  /** Answers about single items of a list, by their place in it, while the step works on the others. */
  parts?: Record<string, string>
  /** How many items there are. */
  all?: number
  tries?: number
  crashes?: number
  /** Why it failed, or was skipped because of an earlier failure. */
  error?: string
  /** What the user should know about the result, e.g. that it was shortened. Each line is a sentence of its own to translate. */
  note?: string
}

export type Schedule = {
  kind: 'workflow'
  id: string
  by?: string
  /** Where the results go. Without it they show only on the board. */
  chat?: string
  on: boolean
  every: 'hour' | 'day'
  hours?: number
  time: string
  days: number[]
  zone: string
  input: string
  next: number | null
  last?: { at: number; state: 'started' | 'missed' | 'failed'; error?: string }
}

export type FlowRun = { by?: string; rev?: number; id: string; workflow: string; state: 'working' | 'done' | 'failed' | 'stopped'; input: string; steps: Record<string, StepRun>; result?: string; startedAt: number; endedAt?: number }

export type Theme = 'system' | 'light' | 'dark'

/** State of the model connection, returned by GET /api/status. */
export type Status = {
  ready: boolean
  /** Model settings can be changed in the app (desktop). */
  editable: boolean
  /** The server is waiting for an access code. */
  locked: boolean
  protected: boolean
  devices?: boolean
  /** An agent's command can be allowed over this connection. */
  safe: boolean
  /** Agents have a browser of their own that can be watched. Older servers do not send this. */
  browser?: boolean
  desktop?: boolean
  /** The server has workflows. Older servers do not send this. */
  workflows?: boolean
  schedules?: boolean
  /** Messages can get emoji reactions. Older servers do not send this. */
  reactions?: boolean
  /** Threads can hang under other threads. Older servers do not send this. */
  nested?: boolean
  notes?: boolean
  modes?: boolean
  chatModels?: boolean
  stepModels?: boolean
  /** The server can install a new release when asked. */
  updates?: boolean
  build?: string
  /** Whether agents can keep files: not where nothing would protect them (`off`) or their key cannot be opened (`sealed`). Older servers do not send this. */
  files?: 'on' | 'off' | 'sealed'
  /** Where the vault with private tokens is: `apart` from the agents, `here` in the same program, or `off`. Older servers do not send this. */
  vault?: 'apart' | 'here' | 'off'
  /** The same for the key to the connected apps, which the vault keeps too. */
  apps?: 'apart' | 'here' | 'off'
  /** Other programs with coding agents can be connected. Older servers do not send it. */
  adapters?: boolean
  dictation?: boolean
  /** The server has a service that reads aloud. Older servers do not send this. */
  speech?: boolean
  httpsOrigin?: string
  push?: string
  pushLevels?: boolean
  /** Name of the computer the server runs on. */
  name?: string
  /** Version of the account settings. */
  rev: number
  /** Accounts and models of the agents. */
  agents: Record<string, Assignment & { ready: boolean; assigned: boolean; rev: number }>
  editor?: Assignment & { ready: boolean; assigned: boolean; rev: number }
  /** Names of the agents from before there was one, by id. They are still in older chats and workflows. */
  former?: Record<string, string>
  appearance?: BotLook
  /** The agent's instructions and skills. */
  shared?: Shared
  /** The default provider. */
  provider: string
  providers: Provider[]
}

/**
 * How the server's update is going. `current` is the version running, `version` the one being talked about,
 * `latest` the newest release, or null when it could not be checked.
 */
export type Update = {
  state: 'idle' | 'checking' | 'current' | 'updating' | 'later' | 'done' | 'failed' | 'error'
  current: string
  latest: string | null
  version?: string
}

/** Older servers do not send `style`. */
export type BotLook = { style?: string; shape: string; color: string; rev: number }

export type Assignment = {
  provider: string
  model: string
  /** Always thinks longer, regardless of the switch in the message field. */
  think?: boolean
  /** The user's own instructions for the agent. */
  notes?: string
  /** Skills only this agent has. */
  skills?: Skill[]
  /** The version the user worked on. */
  rev?: number
}

/** Description of a model provider, from which the settings form is built. */
export type Provider = {
  id: string
  label: string
  /** The program holding the user's account, e.g. Codex. */
  via?: string
  /** The sign-in command of that program. */
  login?: string
  /** Its installation page. */
  install?: string
  /** The server downloads this program itself when the user picks it. */
  downloads?: boolean
  /** The account is signed in to inside the app. */
  signsIn?: boolean
  note?: string
  link?: { label: string; url: string }
  /** Some data, e.g. the model list, has to be fetched through GET /api/providers/:id. */
  dynamic: boolean
  fields: Field[]
}

export type Field = {
  name: string
  label: string
  type: 'secret' | 'url' | 'text' | 'select'
  required?: boolean
  placeholder?: string
  /** The environment variable that sets the field on a server. */
  env?: string
  /** The only values a `select` with a fixed list accepts. */
  options?: string[]
  filled: boolean
  value: string
}

export type QuotaWindow = { used: number; resetsAt?: number }
export type Quota = { fiveHour?: QuotaWindow; weekly?: QuotaWindow; rejected?: boolean }

export type ProviderDetails = {
  /** The account's plan. */
  plan?: string
  fields: Record<string, { value: string; options: { value: string; name: string }[] }>
}

declare global {
  interface Window {
    /** Exposed by electron/preload.cjs, undefined in a browser. */
    desktop?: {
      platform: string
      /** True when connected to the server built into this app, including in desktop dev mode. */
      here?: boolean
      /** The theme chosen in this app, shared by all servers. */
      theme?: Theme
      setTheme(theme: Theme): void
      /** The language chosen in this app, shared by all servers. Older app versions do not have this or `setLanguage`. */
      language?: LanguageChoice
      setLanguage?(language: LanguageChoice): void
      /** Flashes the taskbar icon when the window is in the background. */
      callUser?(): void
      notify?(notice: { icon?: string; title: string; body: string; chat?: string; again?: boolean }): void
      onOpenChat?(listener: (chat?: string) => void): () => void
      /** The servers window: the list, adding a new one (`add`) or a new code for the open one (`renew`). This and the ones below are missing when the window knows just one server. */
      openServers?(why?: 'add' | 'renew'): void
      listServers?(): Promise<DesktopServer[]>
      /** Response time in milliseconds, or null when the server is silent. Older app versions do not have this. */
      measureServer?(id: string): Promise<number | null>
      pickServer?(id: string): void
      /** Name of the open server on the list, instead of the address alone. */
      nameServer?(name: string): void
    }
  }
}

/** A server from the desktop app's list. */
export type DesktopServer = {
  id: string
  name: string
  /** The name given by the user. Older app versions do not have this. */
  label?: string
  /** Built into this app. */
  here: boolean
  current: boolean
}
