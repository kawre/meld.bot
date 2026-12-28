import { createContext } from 'react'
import type { ExtraProps } from 'react-markdown'
import type { Text } from '../i18n/index.ts'
import type { TaskReference } from '../types.ts'

type Element = NonNullable<ExtraProps['node']>
type Child = Element['children'][number]
type Parent = { children: Child[] }
export type Mentionable = { chat: string; references: TaskReference[]; focused?: string; open?(id: string, from?: string): void }

export const TaskReferences = createContext<Mentionable>({ chat: '', references: [] })

export const taskStates: Record<TaskReference['state'], Text> = {
  idle: 'State unknown', unknown: 'State unknown', working: 'Working', waiting: 'Waits for you', done: 'Done', failed: 'Did not work', stopped: 'Was stopped', archived: 'Archived',
}

const MENTION = /(?<![\p{L}\p{N}_#/&.-])((?:task|zadani(?:e|a|u|em))\s+)?#(\d{1,9})(?![\p{L}\p{N}_-]|[.,]\d)/giu
export const mayMention = (text: string) => /#\d/.test(text)
const OTHER = /(?<![\p{L}\p{N}])(?:(?:PR|MR)(?:s|-\p{L}+)?|(?:pull|merge) requests?|issues?|tickets?|discussions?)[\s:]+$/iu
const LITERAL = ['a', 'code', 'pre']

export function splitMentions(text: string, { chat, references }: Mentionable) {
  const parts: { text: string; number?: number }[] = []
  let end = 0
  for (const match of text.matchAll(MENTION)) {
    const [whole, named, digits] = match
    const number = Number(digits)
    if (!references.some((one) => one.number === number && (named || one.chats.includes(chat)))) continue
    if (!named && OTHER.test(text.slice(0, match.index))) continue
    if (match.index > end) parts.push({ text: text.slice(end, match.index) })
    parts.push({ text: whole, number })
    end = match.index + whole.length
  }
  if (end < text.length) parts.push({ text: text.slice(end) })
  return parts
}

export function markMentions(known: Mentionable) {
  const visit = (parent: Parent) => {
    parent.children = parent.children.flatMap((child): Child[] => {
      if (child.type === 'element' && !LITERAL.includes(child.tagName)) visit(child)
      if (child.type !== 'text') return [child]
      return splitMentions(child.value, known).map(({ text, number }) => {
        const value: Child = { type: 'text', value: text }
        return number === undefined ? value : { type: 'element', tagName: 'mark', properties: { dataTask: String(number) }, children: [value] }
      })
    })
  }
  return (tree: object) => visit(tree as Parent)
}
