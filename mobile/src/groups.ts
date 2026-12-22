import AsyncStorage from '@react-native-async-storage/async-storage'
import { useCallback, useMemo, useSyncExternalStore } from 'react'
import { LEAD, useAgents } from '../../src/lib/agents'
import { arrange, type Layout } from '../../src/lib/layout'

const KEY = 'meldbot.layout'
let saved: unknown = null
const listeners = new Set<() => void>()
const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => void listeners.delete(listener)
}
const read = () => saved

export async function loadLayout() {
  try {
    saved = JSON.parse(await AsyncStorage.getItem(KEY) ?? 'null')
  } catch {
    // Bez zapisanego układu zostaje zwykła lista.
  }
}

/** Kolejność agentów i grupy. Telefon ma własny układ, niezależny od komputera. */
export function useLayout() {
  const agents = useAgents()
  const now = useSyncExternalStore(subscribe, read, read)
  const team = useMemo(() => Object.keys(agents).filter((id) => id !== LEAD), [agents])
  const layout = useMemo(() => arrange(now, team), [now, team])
  const change = useCallback((edit: (layout: Layout) => Layout) => {
    saved = edit(arrange(saved, team))
    void AsyncStorage.setItem(KEY, JSON.stringify(saved)).catch(() => {})
    listeners.forEach((listener) => listener())
  }, [team])
  return [layout, change] as const
}
