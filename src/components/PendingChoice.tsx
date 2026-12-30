import { pendingOf } from '../lib/pending'
import type { Message, Turn } from '../types'
import { Icon } from '../ui/Icon'
import { Press } from '../ui/Press'

type Props = { messages?: Message[]; turn?: Turn; onShow(id: string): void }

export function PendingChoice({ messages, turn, onShow }: Props) {
  const pending = pendingOf(messages, turn)
  if (!pending) return null
  const { id, label, question } = pending
  return (
    <Press className="pending-choice" title={question} onPress={() => onShow(id)}>
      <Icon name="question" size={18} bold />
      <span className="pending-choice-text">
        <strong>{label}</strong>
        <span>{question}</span>
      </span>
      <Icon name="chevronUp" size={16} />
    </Press>
  )
}
