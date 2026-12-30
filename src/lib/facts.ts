import { locale, t } from '../i18n/index.ts'
import type { Chat, Fact, Memory } from '../types.ts'
import { nameOf } from './threads.ts'

export const factsFrom = (memory: Memory | undefined, chat: string) => memory?.facts?.filter(({ from }) => from.some((one) => one.chat === chat)) ?? []

export const factsOnlyFrom = (memory: Memory | undefined, chat: string) => factsFrom(memory, chat).filter(({ from }) => from.every((one) => one.chat === chat))

export function sourceOf({ from }: Fact, chats: Chat[]) {
  const last = from.at(-1)
  if (!last) return
  const chat = chats.find(({ id }) => id === last.chat)
  const name = !chat ? t('Deleted thread') : chat.main ? t('Main chat') : nameOf(chat)
  const day = last.at === undefined ? '' : new Date(last.at).toLocaleDateString(locale(), { day: 'numeric', month: 'short', year: 'numeric' })
  return { chat: chat?.id, message: last.message, label: [name, day].filter(Boolean).join(' · '), others: from.length - 1 }
}

export function groupFacts(facts: Fact[]) {
  const groups = new Map<string, Fact[]>()
  for (const fact of facts) groups.set(fact.under, [...(groups.get(fact.under) ?? []), fact])
  return [...groups].map(([under, facts]) => ({ under, facts }))
}
