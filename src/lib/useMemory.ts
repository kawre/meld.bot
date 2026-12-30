import { useEffect, useEffectEvent, useState } from 'react'
import type { Memory } from '../types'
import { type Connection, forgetFacts, getMemory, saveMemory } from './api'

export function useMemory(ready: boolean, to?: Connection) {
  const [memory, setMemory] = useState<Memory>()
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [undo, setUndo] = useState<{ text: string; count: number }>()
  const show = (next: Memory) => {
    setMemory(next)
    setError('')
  }
  const load = useEffectEvent(() => getMemory(to))
  useEffect(() => {
    if (!ready) return
    let left = false
    load().then((next) => left || show(next), (reason: Error) => left || setError(reason.message))
    return () => {
      left = true
    }
  }, [ready])

  async function change(work: () => Promise<Memory>, next?: { text: string; count: number }) {
    setBusy(true)
    try {
      show(await work())
      setUndo(next)
    } catch (reason) {
      setError((reason as Error).message)
    } finally {
      setBusy(false)
    }
  }
  return {
    memory, error, busy,
    forgotten: undo?.count,
    async save(text: string) {
      show(await saveMemory(text, memory!.text, to))
      setUndo(undefined)
    },
    forget: (facts: string[]) => change(() => forgetFacts(facts, to), { text: memory!.text, count: facts.length }),
    bringBack: () => change(() => saveMemory(undo!.text, memory!.text, to)),
  }
}
