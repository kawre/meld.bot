import { useEffect, useRef } from 'react'
import { Alert } from 'react-native'
import type { Answer, Ask } from '../../src/types'

/** Pyta systemowym okienkiem o zgodę na polecenie agenta. Gdy ktoś odpowie na innym urządzeniu, ta odpowiedź już nic nie zmieni. */
export function useConsent(asks: Ask[], safe: boolean, onAnswer: (id: string, answer: Answer) => void) {
  const seen = useRef<string>(null)
  const [ask] = asks
  useEffect(() => {
    if (!ask || ask.id === seen.current) return
    seen.current = ask.id
    const { id, title, detail } = ask
    if (!safe) {
      Alert.alert(`Prośba o zgodę\n${title}`, `${detail}\n\nTa sieć nie jest szyfrowana, więc zgodę dasz w aplikacji na komputerze.`, [
        { text: 'Odmów', style: 'destructive', onPress: () => onAnswer(id, false) },
        { text: 'Dobrze', style: 'cancel' },
      ])
      return
    }
    Alert.alert(`Prośba o zgodę\n${title}`, detail, [
      { text: 'Odmów', style: 'cancel', onPress: () => onAnswer(id, false) },
      { text: 'Zezwalaj do końca odpowiedzi', onPress: () => onAnswer(id, 'all') },
      { text: 'Zezwól raz', onPress: () => onAnswer(id, 'once') },
    ], { cancelable: false })
  }, [ask, safe, onAnswer])
}
