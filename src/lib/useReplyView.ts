import { useLayoutEffect, useRef, useState } from 'react'
import type { Chat, Message, Turn } from '../types'

export type Delivery = NonNullable<Message['delivery']> | 'pending'
export const receiptText = {
  pending: 'Wysyłanie',
  received: 'Odebrano',
  failed: 'Nie potwierdzono odbioru',
  cancelled: 'Wysyłanie zatrzymane',
}

type Beat = 'nod' | 'dots' | null

/** Desktop i telefon pokazują tę samą fazę odpowiedzi, niezależnie od szybkości strumienia. */
export function replyView({ messages }: Chat, turn?: Turn, phase: Beat = null) {
  const last = messages.at(-1)
  const all = turn ? [...messages, ...turn.tail] : messages
  const deliveryOf = (message: Message): Delivery | undefined => {
    if (message.role !== 'user') return
    if (turn && message === last) return turn.accepted ? 'received' : 'pending'
    return message.delivery ?? (turn?.tail.includes(message) ? 'pending' : undefined)
  }
  // Ostatnie, co agent już przeczytał: pytanie albo dopisek.
  const heard = all.findLastIndex((message) => deliveryOf(message) === 'received')
  const acknowledged = turn ? turn.accepted : last?.role === 'assistant' && !last.error
  const receivedId = acknowledged ? all[heard]?.id : undefined
  const beat = receivedId ? phase : null
  const working = Boolean(turn?.accepted || beat)
  const rows = beat === 'nod' ? all.filter((message, index) => index <= heard || message.role === 'user') : all
  const tail = rows.at(-1)
  const delivery = tail && deliveryOf(tail)
  const canRetry = !turn && !!tail && tail === last

  return { rows, tail, delivery, deliveryOf, canRetry, receivedId, beat, working }
}

// Bardzo szybka odpowiedź może przyjść w tej samej klatce co potwierdzenie.
// Krótka sekwencja dotyczy tylko prezentacji. Nigdy nie wstrzymuje żądania ani zapisu.
export function useReplyView(chat: Chat, turn: Turn | undefined, still: boolean) {
  const [phase, setPhase] = useState<Beat>(null)
  const view = replyView(chat, turn, phase)
  const { receivedId } = view
  const seen = useRef(receivedId)
  useLayoutEffect(() => {
    const fresh = receivedId && receivedId !== seen.current
    seen.current = receivedId
    if (!fresh || still) {
      setPhase(null)
      return
    }
    setPhase('nod')
    const dots = setTimeout(() => setPhase('dots'), 410)
    const settle = setTimeout(() => setPhase(null), 910)
    return () => {
      clearTimeout(dots)
      clearTimeout(settle)
    }
  }, [receivedId, still])
  return view
}
