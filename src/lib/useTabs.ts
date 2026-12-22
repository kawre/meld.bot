import { useEffect, useState } from 'react'
import type { Chat } from '../types'
import { useStored } from './useStored'

/** Otwarte karty oraz historia wstecz/dalej. `null` oznacza ekran startowy. */
export function useTabs(chats: Chat[], activeId: string | null, open: (id: string | null) => void) {
  const [ids, setIds] = useStored<string[]>('meldbot.tabs', [])
  const [trail, setTrail] = useState<{ items: (string | null)[]; at: number }>({ items: [null], at: 0 })

  // Rozmowę można otworzyć z wielu miejsc, więc śledzimy sam wynik.
  useEffect(() => {
    if (activeId) setIds((all) => (all.includes(activeId) ? all : [...all, activeId]))
    setTrail((now) =>
      now.items[now.at] === activeId ? now : { items: [...now.items.slice(0, now.at + 1), activeId], at: now.at + 1 },
    )
  }, [activeId])

  const tabs = ids.flatMap((id) => chats.find((chat) => chat.id === id) ?? [])

  /** Najbliższe miejsce w historii, pomijając usunięte rozmowy i powtórzenia. */
  function find(step: 1 | -1) {
    for (let at = trail.at + step; at >= 0 && at < trail.items.length; at += step) {
      const id = trail.items[at]
      if (id !== activeId && (id === null || chats.some((chat) => chat.id === id))) return at
    }
    return null
  }
  const move = (at: number | null) => {
    if (at === null) return undefined
    return () => {
      setTrail({ ...trail, at })
      open(trail.items[at])
    }
  }

  function close(id: string) {
    if (id === activeId) {
      const index = tabs.findIndex((chat) => chat.id === id)
      open((tabs[index + 1] ?? tabs[index - 1])?.id ?? null)
    }
    setIds((all) => all.filter((other) => other !== id))
  }

  return { tabs, close, back: move(find(-1)), forward: move(find(1)) }
}
