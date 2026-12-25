import { useEffect, useRef } from 'react'
import { Alert } from 'react-native'
import { fromServer, t } from '../../src/i18n'
import { type Connection, enterToken } from '../../src/lib/api'
import { askTitle, unsafeOf, writeAsk } from '../../src/lib/asks'
import type { Answer, Ask } from '../../src/types'
import { ask as prompt } from './ask'

/** Asks for permission for an agent's command or change in the app with a system dialog. If someone answers on another device, this answer changes nothing. */
export function useConsent(asks: Ask[], safe: boolean, onAnswer: (id: string, answer: Answer) => void, connection: Connection) {
  const seen = useRef<string>(null)
  const open = useRef(asks)
  useEffect(() => {
    open.current = asks
  })
  const [ask] = asks
  useEffect(() => {
    if (!ask || ask.id === seen.current) return
    seen.current = ask.id
    const { id, once } = ask
    const detail = writeAsk(ask)
    const title = `${askTitle(ask)}\n${fromServer(ask.title)}`
    if (!safe) {
      Alert.alert(title, `${detail}\n\n${unsafeOf(ask)}`, [
        { text: t('Refuse'), style: 'destructive', onPress: () => onAnswer(id, false) },
        { text: t('OK'), style: 'cancel' },
      ])
      return
    }
    if (ask.secret) {
      const request = (problem?: string) => prompt({
        title, action: t('Save'), note: [problem, detail].filter(Boolean).join('\n\n'), secret: true,
        onCancel: () => onAnswer(id, false),
        onAnswer: (value) => void enterToken(id, value, connection).catch((error: Error) =>
          open.current.some((one) => one.id === id) ? request(error.message) : Alert.alert(t('Something went wrong'), error.message)),
      })
      request()
      return
    }
    Alert.alert(title, detail, [
      { text: t('Refuse'), style: 'cancel', onPress: () => onAnswer(id, false) },
      ...(once ? [] : [{ text: t('Allow until the reply ends'), onPress: () => onAnswer(id, 'all') }]),
      { text: t('Allow once'), onPress: () => onAnswer(id, 'once') },
    ], { cancelable: false })
  }, [ask, safe, onAnswer, connection])
}
