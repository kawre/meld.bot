import { Alert } from 'react-native'
import { t } from '../../src/i18n'
import type { Question } from './ask-types'

/** The system prompt with a text field. An empty answer changes nothing, unless `empty`. */
export function ask({ title, action, value = '', note, secret, empty, onAnswer, onCancel }: Question) {
  Alert.prompt(title, note, [
    { text: t('Cancel'), style: 'cancel', onPress: onCancel },
    { text: action, onPress: (text?: string) => (secret || empty || text?.trim()) && onAnswer(text?.trim() ?? '') },
  ], secret ? 'secure-text' : 'plain-text', value)
}

export const AskHost = () => null
