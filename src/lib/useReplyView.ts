import { useLayoutEffect, useRef, useState } from 'react'
import type { Chat, Message, Turn } from '../types'
import { gather } from './deeds.ts'
import { rowFrom } from './reading.ts'

export type Delivery = NonNullable<Message['delivery']> | 'pending'
export const receiptText = {
  pending: 'Sending',
  received: 'Received',
  failed: 'Delivery not confirmed',
  cancelled: 'Sending stopped',
} as const

type Beat = 'nod' | 'dots' | null

/** Desktop and phone show the same phase of the reply, whatever the speed of the stream. */
export function replyView({ messages }: Chat, turn?: Turn, phase: Beat = null, technical = false, line?: string) {
  const last = messages.at(-1)
  const all = turn ? [...messages, ...turn.tail] : messages
  const deliveryOf = (message: Message): Delivery | undefined => {
    if (message.role !== 'user') return
    if (turn && message === last) return turn.accepted ? 'received' : 'pending'
    return message.delivery ?? (turn?.tail.includes(message) ? 'pending' : undefined)
  }
  // The last thing the agent has read: a question or a follow-up.
  const heard = all.findLastIndex((message) => deliveryOf(message) === 'received')
  const acknowledged = turn ? turn.accepted : last?.role === 'assistant' && !last.error
  const receivedId = acknowledged ? all[heard]?.id : undefined
  const beat = receivedId ? phase : null
  const working = Boolean(turn?.accepted || beat)
  const shown = beat === 'nod' ? all.filter((message, index) => index <= heard || message.role === 'user') : all
  const rows = gather(shown, technical)
  const tail = rows.at(-1)
  const fresh = rowFrom(rows, all, line)
  const delivery = tail && deliveryOf(tail)
  const canRetry = !turn && !!tail && shown.at(-1) === last

  return { rows, tail, fresh, delivery, deliveryOf, canRetry, receivedId, beat, working }
}

// A very fast reply can arrive in the same frame as the receipt.
// The short sequence concerns presentation only. It never holds up a request or a save.
export function useReplyView(chat: Chat, turn: Turn | undefined, still: boolean, technical = false, line?: string) {
  const [phase, setPhase] = useState<Beat>(null)
  const view = replyView(chat, turn, phase, technical, line)
  const { receivedId } = view
  const seen = useRef(receivedId)
  const hadTurn = useRef(false)
  useLayoutEffect(() => {
    const fresh = receivedId && receivedId !== seen.current && (turn || hadTurn.current)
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
  useLayoutEffect(() => {
    hadTurn.current = Boolean(turn)
  }, [turn])
  return view
}
