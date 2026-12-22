import { Alert } from 'react-native'
import type { Question } from './ask-types'

/** Systemowe okienko z polem tekstowym. Pusta odpowiedź nic nie zmienia. */
export function ask({ title, action, value = '', onAnswer }: Question) {
  Alert.prompt(title, undefined, [
    { text: 'Anuluj', style: 'cancel' },
    { text: action, onPress: (text?: string) => text?.trim() && onAnswer(text.trim()) },
  ], 'plain-text', value)
}

export const AskHost = () => null
