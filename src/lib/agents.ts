import { useSyncExternalStore } from 'react'
import { onLanguage, t, type Text } from '../i18n/index.ts'
import type { Appearance } from '../skin/contract'
import type { Status } from '../types'

export type AgentId = string
export type Look = { name: string; role: string } & Omit<Appearance, 'expression'>
export type Agent = Look & Appearance & { intro?: string; prompts: [title: string, text: string][]; custom?: boolean }
type Agents = Record<AgentId, Agent>
type BuiltIn = Omit<Agent, 'role' | 'intro' | 'prompts'> & { role: Text; intro: Text; prompts: [title: Text, text: Text][] }

const builtIn: Record<AgentId, BuiltIn> = {
  meldbot: {
    name: 'Meld Bot', role: 'Team lead', shape: 'ghost', color: '#B49AFF', expression: 'curious',
    intro: 'Give me any task. I will do it myself or share it out between the team.',
    prompts: [
      ['Delegate to the team', 'Split this task between the team and combine the results: '],
      ['Explain something', 'Explain with a simple example how this works: '],
      ['Look something up', 'Search the web and answer briefly, with sources: '],
    ],
  },
  byte: {
    name: 'Byte', role: 'Coding', shape: 'squircle', color: '#58DFBD', expression: 'attentive',
    intro: 'Show me the code or the error, and we will get to the bottom of it.',
    prompts: [
      ['Find a bug', 'Find the cause of the bug and show the smallest fix. Here is the code and the error message:\n'],
      ['Write tests', 'Write tests for this code, covering edge cases:\n'],
      ['Explain code', 'Explain step by step what this code does:\n'],
    ],
  },
  luna: {
    name: 'Luna', role: 'Writing', shape: 'cloud', color: '#FF92B6', expression: 'happy',
    intro: 'Bring me something to write, shorten or put more kindly.',
    prompts: [
      ['Shorten a text', 'Cut this text in half, keeping my style and the most important information:\n'],
      ['Write an e-mail', 'Write a short, polite e-mail about '],
      ['Correct mistakes', 'Correct the mistakes in this text and list what you changed:\n'],
    ],
  },
  atlas: {
    name: 'Atlas', role: 'Planning', shape: 'triangle', color: '#FFB444', expression: 'proud',
    intro: 'Tell me where you want to get to, and I will lay out the steps.',
    prompts: [
      ['Make a plan', 'Break down into concrete steps how to reach this goal: '],
      ['Compare options', 'Compare the cost, time and risk of these options. Which one is worth choosing?\n'],
      ['Plan a trip', 'Plan a trip day by day. Where, when and with whom: '],
    ],
  },
}

/** Colors to choose from for a custom agent. */
export const agentColors = ['#B49AFF', '#73B7FF', '#58DFBD', '#A8D95B', '#FFB444', '#FF8A65', '#FF92B6', '#D7D3E0']

/** The team lead: the start screen and chats without an agent belong to it. */
export const LEAD = 'meldbot'
const STORE = 'meldbot.agents'
const listeners = new Set<() => void>()
let looks: Record<AgentId, Look> = {}
try {
  // Custom agents are in the app settings; a copy lets us show them right after start.
  looks = JSON.parse(localStorage.getItem(STORE) ?? '{}')
} catch {
  // They will show up after connecting.
}
let current = merge()

function merge(): Agents {
  const own = Object.entries(looks).map(([id, look]): [string, Agent] => [
    id,
    { ...look, expression: 'curious', prompts: [], custom: true },
  ])
  const ours = Object.entries(builtIn).map(([id, agent]): [string, Agent] => [
    id,
    { ...agent, role: t(agent.role), intro: t(agent.intro), prompts: agent.prompts.map(([title, text]) => [t(title), t(text)]) },
  ])
  return Object.fromEntries([...ours, ...own])
}
function update() {
  current = merge()
  for (const listener of listeners) listener()
}
onLanguage(update)

/** Takes custom agents from the app's state. */
export function syncAgents({ agents }: Status) {
  // A locked server does not list agents, which does not mean there are none.
  if (Object.keys(agents).length === 0) return
  const next = Object.fromEntries(Object.entries(agents).flatMap(([id, { custom }]) => (custom ? [[id, custom]] : [])))
  if (JSON.stringify(next) === JSON.stringify(looks)) return
  looks = next
  try {
    localStorage.setItem(STORE, JSON.stringify(looks))
  } catch {
    // Storage is blocked: agents will load from the state.
  }
  update()
}

const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => void listeners.delete(listener)
}
const read = () => current
export const useAgents = () => useSyncExternalStore(subscribe, read, read)
/** The lead takes over the chats of a removed agent. */
export const agentOf = (agents: Agents, id = LEAD) => agents[id] ?? agents[LEAD]
export const useAgent = (id?: AgentId) => agentOf(useAgents(), id)
