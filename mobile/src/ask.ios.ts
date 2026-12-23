import { Alert } from 'react-native'
import { t } from '../../src/i18n'
import type { Question } from './ask-types'

/** The system prompt with a text field. An empty answer changes nothing. */
export function ask({ title, action, value = '', onAnswer }: Question) {
  Alert.prompt(title, undefined, [
    { text: t('Cancel'), style: 'cancel' },
    { text: action, onPress: (text?: string) => text?.trim() && onAnswer(text.trim()) },
  ], 'plain-text', value)
}

export const AskHost = () => null
