import { useIsFocused } from 'expo-router'
import { useEffect, useRef } from 'react'
import { Alert } from 'react-native'
import { fromServer, t } from '../../src/i18n'
import { enterToken } from '../../src/lib/api'
import { askTitle, unsafeOf, writeAsk } from '../../src/lib/asks'
import type { Answer, Ask } from '../../src/types'
import { ask as prompt } from './ask'
import { useConversations } from './chats'

/** Asks for permission for an agent's command or change in the app with a system dialog. If someone answers on another device, this answer changes nothing. */
export function useConsent(asks: Ask[], safe: boolean, onAnswer: (id: string, answer: Answer) => void) {
  const seen = useRef<string>(null)
  const { connection } = useConversations()
  const open = useRef(asks)
  const reply = useRef(onAnswer)
  useEffect(() => {
    reply.current = onAnswer
    open.current = asks
  })
  const focused = useIsFocused()
  const ask = focused ? asks[0] : undefined
  useEffect(() => {
    if (!ask) seen.current = null
    if (!ask || ask.id === seen.current) return
    seen.current = ask.id
    const { id, once } = ask
    const detail = writeAsk(ask)
    const title = `${askTitle(ask)}\n${fromServer(ask.title)}`
    if (!safe) {
      Alert.alert(title, `${detail}\n\n${unsafeOf(ask)}`, [
        { text: t('Refuse'), style: 'destructive', onPress: () => reply.current(id, false) },
        { text: t('OK'), style: 'cancel' },
      ])
      return
    }
    if (ask.secret) {
      const request = (problem?: string) => prompt({
        title, action: t('Save'), note: [problem, detail].filter(Boolean).join('\n\n'), secret: true,
        onCancel: () => reply.current(id, false),
        onAnswer: (value) => void enterToken(id, value, connection).catch((error: Error) =>
          open.current.some((one) => one.id === id) ? request(error.message) : Alert.alert(t('Something went wrong'), error.message)),
      })
      request()
      return
    }
    Alert.alert(title, detail, [
      { text: t('Refuse'), style: 'cancel', onPress: () => reply.current(id, false) },
      ...(once ? [] : [{ text: t('Allow until the reply ends'), onPress: () => reply.current(id, 'all') }]),
      { text: t('Allow once'), onPress: () => reply.current(id, 'once') },
    ], { cancelable: false })
  }, [ask, safe, connection])
}
