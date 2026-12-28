import { useEffect } from 'react'

type TextField = { value: string; type: string; isConnected: boolean }

const holds = new Set<object>()
const typed = new Set<TextField>()

export function hold() {
  const key = {}
  holds.add(key)
  return () => void holds.delete(key)
}

export function noteTyping({ target }: { target: unknown }) {
  const field = target as TextField
  if (typeof field?.value === 'string' && !['checkbox', 'radio', 'file'].includes(field.type)) typed.add(field)
}

export function isUnsaved() {
  for (const field of typed) if (!field.isConnected || !field.value) typed.delete(field)
  return holds.size > 0 || typed.size > 0
}

export function useUnsaved(on: boolean) {
  useEffect(() => (on ? hold() : undefined), [on])
}
