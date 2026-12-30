import type { Assignment, Chat, Status } from '../types.ts'
import type { Account } from './useAccounts.ts'

export function isNewServer({ editable, locked, providers, agents, editor }: Status, chats: Chat[]) {
  if (!editable || locked || chats.some(({ messages }) => messages.length > 0) || !providers.some(({ login }) => login)) return false
  const chosen = [...Object.values(agents), ...(editor ? [editor] : [])].some(({ assigned }) => assigned)
  return !chosen && !providers.some(({ fields }) => fields.some(({ type, filled }) => type === 'secret' && filled))
}

export function shareAccounts(agents: Status['agents'], accounts: Account[]): Record<string, Assignment> {
  const connected = accounts.flatMap(({ provider, details }) => (details ? [{ provider: provider.id, model: details.fields.model?.value ?? '' }] : []))
  if (connected.length === 0) return {}
  const free = Object.entries(agents).filter(([, { assigned }]) => !assigned)
  return Object.fromEntries(free.map(([id, { rev }], index) => [id, { ...connected[index % connected.length], rev }]))
}
