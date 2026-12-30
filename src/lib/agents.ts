import { faces } from '../../core/appearance.js'
import { useSyncExternalStore } from 'react'
import { EDITOR } from '../../core/flow.js'
import { onLanguage, t, type Text } from '../i18n/index.ts'
import type { Appearance } from '../skin/contract'
import type { Status } from '../types'

export type AgentId = string
export type Agent = { name: string; role: string } & Appearance & { greeting: string; prompts: [title: string, text: string][] }
type Agents = Record<AgentId, Agent>

const prompts: [title: Text, text: Text][] = [
  ['Plan my day', 'Help me plan today. What I have to do: '],
  ['Look something up', 'Search the web and answer briefly, with sources: '],
  ['Write an e-mail', 'Write a short, polite e-mail about '],
  ['Explain something', 'Explain with a simple example how this works: '],
]

/** Colors of the app that tell things apart, e.g. connected programs without an icon. */
export const accents = ['#B49AFF', '#73B7FF', '#58DFBD', '#A8D95B', '#FFB444', '#FF8A65', '#FF92B6', '#D7D3E0']

/** The one agent. Every chat is with it. */
export const LEAD = 'meldbot'
/** Older chats and workflows still name the agents from before there was one. */
const FORMER_COLOR = '#D7D3E0'
const STORE = 'meldbot.former'
const listeners = new Set<() => void>()
let former: Record<AgentId, string> = {}
try {
  former = JSON.parse(localStorage.getItem(STORE) ?? '{}')
} catch {
  // The names will come after connecting.
}
let appearance: Appearance = faces.meldbot
let editor = editorLook()
let current = everyone()

function editorLook(): Agent {
  return { name: t('Workflow editor'), role: t('Builds workflows'), ...faces.editor, greeting: t('What should this workflow do?'), prompts: [] }
}

function everyone(): Agents {
  const lead: Agent = {
    name: 'Meld Bot', role: t('Your assistant'), ...faces.meldbot,
    greeting: t('What should we get done?'),
    prompts: prompts.map(([title, text]) => [t(title), t(text)]),
  }
  return {
    ...Object.fromEntries(Object.entries(former).map(([id, name]) => [id, { ...lead, name, role: '', style: 'jelly', color: FORMER_COLOR, prompts: [] }])),
    [LEAD]: { ...lead, ...appearance },
  }
}
function update() {
  editor = editorLook()
  current = everyone()
  for (const listener of listeners) listener()
}
onLanguage(update)

/** Takes the names of former agents from the app's state. */
export function syncAgents({ former: next, appearance: saved }: Status) {
  const { style, shape, color } = { ...faces.meldbot, ...saved }
  if (next && JSON.stringify(next) !== JSON.stringify(former)) {
    former = next
    try {
      localStorage.setItem(STORE, JSON.stringify(former))
    } catch {
      // Storage is blocked: the names will load from the state.
    }
  } else if (appearance.style === style && appearance.shape === shape && appearance.color === color) return
  appearance = { ...faces.meldbot, style, shape, color }
  update()
}

const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => void listeners.delete(listener)
}
const read = () => current
export const useAgents = () => useSyncExternalStore(subscribe, read, read)
export const agentOf = (agents: Agents, id = LEAD) => (id === EDITOR ? editor : agents[id] ?? agents[LEAD])
export const useAgent = (id?: AgentId) => agentOf(useAgents(), id)
