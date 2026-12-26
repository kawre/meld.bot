import { useSyncExternalStore } from 'react'
import { EDITOR, ownerOf } from '../../core/flow.js'
import { onLanguage, t, type Text } from '../i18n/index.ts'
import type { Appearance } from '../skin/contract'
import type { Status, Workflow } from '../types'

export type AgentId = string
export type Look = { name: string; role: string } & Omit<Appearance, 'expression'>
export type Agent = Look & Appearance & { greeting: string; prompts: [title: string, text: string][]; custom?: boolean }
type Agents = Record<AgentId, Agent>
type BuiltIn = Omit<Agent, 'role' | 'greeting' | 'prompts'> & { role: Text; greeting: Text; prompts: [title: Text, text: Text][] }

const builtIn: Record<AgentId, BuiltIn> = {
  meldbot: {
    name: 'Meld Bot', role: 'Team lead', shape: 'ghost', color: '#B49AFF', expression: 'curious',
    greeting: 'What should we get done?',
    prompts: [
      ['Delegate to the team', 'Split this task between the team and combine the results: '],
      ['Explain something', 'Explain with a simple example how this works: '],
      ['Look something up', 'Search the web and answer briefly, with sources: '],
    ],
  },
  byte: {
    name: 'Byte', role: 'Coding', shape: 'squircle', color: '#58DFBD', expression: 'attentive',
    greeting: 'What are we building?',
    prompts: [
      ['Find a bug', 'Find the cause of the bug and show the smallest fix. Here is the code and the error message:\n'],
      ['Write tests', 'Write tests for this code, covering edge cases:\n'],
      ['Explain code', 'Explain step by step what this code does:\n'],
    ],
  },
  luna: {
    name: 'Luna', role: 'Writing', shape: 'cloud', color: '#FF92B6', expression: 'happy',
    greeting: 'What are we writing?',
    prompts: [
      ['Shorten a text', 'Cut this text in half, keeping my style and the most important information:\n'],
      ['Write an e-mail', 'Write a short, polite e-mail about '],
      ['Correct mistakes', 'Correct the mistakes in this text and list what you changed:\n'],
    ],
  },
  atlas: {
    name: 'Atlas', role: 'Planning', shape: 'triangle', color: '#FFB444', expression: 'proud',
    greeting: 'Where are we headed?',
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
let editor = editorLook()

function editorLook(): Agent {
  return { name: t('Workflow editor'), role: t('Builds workflows'), shape: 'hexagon', color: '#73B7FF', expression: 'attentive', greeting: t('What should this workflow do?'), prompts: [] }
}

function merge(): Agents {
  const own = Object.entries(looks).map(([id, look]): [string, Agent] => [
    id,
    { ...look, expression: 'curious', greeting: t('What can I do for you?'), prompts: [], custom: true },
  ])
  const ours = Object.entries(builtIn).map(([id, agent]): [string, Agent] => [
    id,
    { ...agent, role: t(agent.role), greeting: t(agent.greeting), prompts: agent.prompts.map(([title, text]) => [t(title), t(text)]) },
  ])
  return Object.fromEntries([...ours, ...own])
}
function update() {
  current = merge()
  editor = editorLook()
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
export const agentOf = (agents: Agents, id = LEAD) => (id === EDITOR ? editor : agents[id] ?? agents[LEAD])
export function flowsByAgent(agents: Agents, workflows: Workflow[]): [agent: AgentId, workflows: Workflow[]][] {
  const sorted = [...workflows].sort((a, b) => b.updatedAt - a.updatedAt)
  return Object.keys(agents).flatMap((id) => {
    const own = sorted.filter((flow) => ownerOf(flow, agents) === id)
    return own.length > 0 ? [[id, own]] : []
  })
}
export const useAgent = (id?: AgentId) => agentOf(useAgents(), id)
