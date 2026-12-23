import { useSyncExternalStore } from 'react'
import type { Appearance } from '../skin/contract'
import type { Status } from '../types'

export type AgentId = string
export type Look = { name: string; role: string } & Omit<Appearance, 'expression'>
export type Agent = Look & Appearance & { prompts: [title: string, text: string][]; custom?: boolean }
type Agents = Record<AgentId, Agent>

const builtIn: Agents = {
  meldbot: {
    name: 'Meld Bot', role: 'Szef zespołu', shape: 'ghost', color: '#B49AFF', expression: 'curious',
    prompts: [
      ['Zleć zespołowi', 'Rozdziel to zadanie między zespół i połącz wyniki: '],
      ['Wyjaśnij mi', 'Wyjaśnij mi na prostym przykładzie, jak działa '],
    ],
  },
  byte: {
    name: 'Byte', role: 'Kod', shape: 'squircle', color: '#58DFBD', expression: 'attentive',
    prompts: [
      ['Znajdź błąd', 'Znajdź przyczynę błędu i pokaż najmniejszą poprawkę. Oto kod i komunikat błędu:\n'],
      ['Napisz testy', 'Napisz testy dla tego kodu, uwzględniając przypadki brzegowe:\n'],
    ],
  },
  luna: {
    name: 'Luna', role: 'Pisanie', shape: 'cloud', color: '#FF92B6', expression: 'happy',
    prompts: [
      ['Skróć tekst', 'Skróć ten tekst o połowę, zachowując mój styl i najważniejsze informacje:\n'],
      ['Napisz e-mail', 'Napisz krótki, uprzejmy e-mail w sprawie '],
    ],
  },
  atlas: {
    name: 'Atlas', role: 'Planowanie', shape: 'triangle', color: '#FFB444', expression: 'proud',
    prompts: [
      ['Ułóż plan', 'Rozpisz na konkretne kroki, jak osiągnąć ten cel: '],
      ['Porównaj opcje', 'Porównaj koszty, czas i ryzyko tych opcji. Którą warto wybrać?\n'],
    ],
  },
}

/** Kolory do wyboru dla własnego agenta. */
export const agentColors = ['#B49AFF', '#73B7FF', '#58DFBD', '#A8D95B', '#FFB444', '#FF8A65', '#FF92B6', '#D7D3E0']

/** Szef zespołu: ekran początkowy i rozmowy bez agenta należą do niego. */
export const LEAD = 'meldbot'
const STORE = 'meldbot.agents'
const listeners = new Set<() => void>()
let looks: Record<AgentId, Look> = {}
try {
  // Własni agenci są w ustawieniach aplikacji; kopia pozwala pokazać ich od razu po starcie.
  looks = JSON.parse(localStorage.getItem(STORE) ?? '{}')
} catch {
  // Pokażą się po połączeniu.
}
let current = merge()

function merge(): Agents {
  const own = Object.entries(looks).map(([id, look]): [string, Agent] => [
    id,
    { ...look, expression: 'curious', prompts: [], custom: true },
  ])
  return { ...builtIn, ...Object.fromEntries(own) }
}

/** Przyjmuje własnych agentów ze stanu aplikacji. */
export function syncAgents({ agents }: Status) {
  // Zablokowany serwer nie podaje agentów, a to nie znaczy, że ich nie ma.
  if (Object.keys(agents).length === 0) return
  const next = Object.fromEntries(Object.entries(agents).flatMap(([id, { custom }]) => (custom ? [[id, custom]] : [])))
  if (JSON.stringify(next) === JSON.stringify(looks)) return
  looks = next
  current = merge()
  try {
    localStorage.setItem(STORE, JSON.stringify(looks))
  } catch {
    // Zablokowany zapis: agenci wczytają się ze stanu.
  }
  for (const listener of listeners) listener()
}

const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => void listeners.delete(listener)
}
const read = () => current
export const useAgents = () => useSyncExternalStore(subscribe, read, read)
/** Rozmowy usuniętego agenta przejmuje szef. */
export const agentOf = (agents: Agents, id = LEAD) => agents[id] ?? agents[LEAD]
export const useAgent = (id?: AgentId) => agentOf(useAgents(), id)
