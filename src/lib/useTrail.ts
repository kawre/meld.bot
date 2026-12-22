import { useEffect, useState } from 'react'
import type { Chat } from '../types'

/** Historia wstecz/dalej. `null` oznacza ekran startowy. */
export function useTrail(chats: Chat[], activeId: string | null, open: (id: string | null) => void) {
  const [trail, setTrail] = useState<{ items: (string | null)[]; at: number }>({ items: [null], at: 0 })

  // Rozmowę można otworzyć z wielu miejsc, więc śledzimy sam wynik.
  useEffect(() => {
    setTrail((now) =>
      now.items[now.at] === activeId ? now : { items: [...now.items.slice(0, now.at + 1), activeId], at: now.at + 1 },
    )
  }, [activeId])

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

  return { back: move(find(-1)), forward: move(find(1)) }
}
