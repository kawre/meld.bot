import { useRef, useState } from 'react'
import type { Choice, ChoiceAnswer } from '../types'
import { newId } from './ids'

export type Choose = (answer: ChoiceAnswer, reply: string) => Promise<unknown>

export function useChoice({ kind, answer, closed }: Choice, onChoose?: Choose) {
  const [marked, setMarked] = useState<number[]>([])
  const [other, setOther] = useState('')
  const [sent, setSent] = useState<ChoiceAnswer | null>(null)
  const [problem, setProblem] = useState('')
  const last = useRef({ answer: { picked: [] } as ChoiceAnswer, reply: '' })

  const state: 'waiting' | 'sending' | 'failed' | 'answered' | 'closed' = answer ? 'answered' : closed ? 'closed' : sent ? 'sending' : problem ? 'failed' : 'waiting'
  const usable = Boolean(onChoose) && (state === 'waiting' || state === 'failed')
  const words = other.trim()

  function post() {
    if (!usable || !onChoose) return
    const { answer, reply } = last.current
    setSent(answer)
    setProblem('')
    onChoose(answer, reply).catch((error: Error) => {
      setSent(null)
      setProblem(error.message)
    })
  }
  function send(answer: ChoiceAnswer) {
    if (!usable) return
    last.current = { answer, reply: newId() }
    post()
  }

  const chosen = answer ?? sent ?? (state === 'failed' && kind !== 'many' ? last.current.answer : { picked: marked })
  return {
    state, usable, other, setOther, problem,
    isPicked: (index: number) => chosen.picked.includes(index),
    said: answer?.other,
    filled: words !== '' || (kind === 'many' && marked.length > 0),
    pick(index: number) {
      if (!usable) return
      if (kind !== 'many') return send({ picked: [index] })
      setMarked((now) => (now.includes(index) ? now.filter((one) => one !== index) : [...now, index]))
    },
    confirm: () => send({ picked: kind === 'many' ? marked : [], ...(words && { other: words }) }),
    retry: post,
  }
}
