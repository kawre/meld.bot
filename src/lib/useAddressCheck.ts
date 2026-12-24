import { useEffect, useEffectEvent, useRef, useState } from 'react'

const PAUSE = 600

type Found = { url: string; name: string; open: boolean; code: string }
type Result = { text: string; server?: Found; error?: string }

export function useAddressCheck(address: string, active: boolean, check: (text: string) => Promise<Found>, onFound: (server: Found) => void) {
  const text = address.trim()
  const [result, setResult] = useState<Result | null>(null)
  const [attempt, setAttempt] = useState(0)
  const now = useRef(false)
  const known = result?.text === text ? result : null
  const waiting = active && text !== '' && !known

  const ask = useEffectEvent(check)
  const found = useEffectEvent(onFound)
  useEffect(() => {
    if (!waiting) return
    let gone = false
    const timer = setTimeout(() => {
      ask(text).then(
        (server) => {
          if (gone) return
          setResult({ text, server })
          found(server)
        },
        (reason: Error) => {
          if (!gone) setResult({ text, error: reason.message })
        },
      )
    }, now.current ? 0 : PAUSE)
    now.current = false
    return () => {
      gone = true
      clearTimeout(timer)
    }
  }, [text, waiting, attempt])

  return {
    server: known?.server,
    error: known?.error ?? '',
    checking: waiting,
    retry() {
      if (!text) return
      now.current = true
      setResult(null)
      setAttempt((count) => count + 1)
    },
  }
}
