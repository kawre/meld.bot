import { useEffect, useRef } from 'react'
import { Alert } from 'react-native'
import { fromServer, t } from '../../src/i18n'
import { writeAsk } from '../../src/lib/asks'
import type { Answer, Ask } from '../../src/types'

/** Asks for permission for an agent's command or change in the app with a system dialog. If someone answers on another device, this answer changes nothing. */
export function useConsent(asks: Ask[], safe: boolean, onAnswer: (id: string, answer: Answer) => void) {
  const seen = useRef<string>(null)
  const [ask] = asks
  useEffect(() => {
    if (!ask || ask.id === seen.current) return
    seen.current = ask.id
    const { id, once } = ask
    const detail = writeAsk(ask)
    const title = `${t('Permission request')}\n${fromServer(ask.title)}`
    if (!safe) {
      Alert.alert(title, `${detail}\n\n${t('This network is not encrypted, so allow it in the app on your computer.')}`, [
        { text: t('Refuse'), style: 'destructive', onPress: () => onAnswer(id, false) },
        { text: t('OK'), style: 'cancel' },
      ])
      return
    }
    Alert.alert(title, detail, [
      { text: t('Refuse'), style: 'cancel', onPress: () => onAnswer(id, false) },
      ...(once ? [] : [{ text: t('Allow until the reply ends'), onPress: () => onAnswer(id, 'all') }]),
      { text: t('Allow once'), onPress: () => onAnswer(id, 'once') },
    ], { cancelable: false })
  }, [ask, safe, onAnswer])
}
