import { isOpen } from '../../core/choice.js'
import { t } from '../i18n/index.ts'
import type { Message, Turn } from '../types'

export type Goal = { id: string }

export function pendingOf(messages: Message[] = [], turn?: Turn) {
  const open = [...messages, ...(turn?.tail ?? [])].flatMap(({ id, choice }) => (choice && isOpen(choice) ? [{ id, choice }] : []))
  if (open.length === 0) return
  const [{ id, choice }] = open
  const label = open.length > 1 ? t('Waiting for your answers: {count}', { count: open.length })
    : choice.kind === 'confirm' ? t('Waiting for your confirmation') : t('Waiting for your answer')
  return { id, label, question: choice.question }
}
