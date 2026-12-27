import { requestRecordingPermissionsAsync, useAudioStream } from 'expo-audio'
import { File } from 'expo-file-system'
import { useEffect, useRef, useState } from 'react'
import { Alert, AppState, Linking } from 'react-native'
import { LIMITS } from '../../core/dictation'
import { t } from '../../src/i18n'
import { transcribe } from '../../src/lib/api'
import { RATE } from '../../src/lib/wav'
import { useConversations } from './chats'
import { haptics } from './haptics'

type State = 'idle' | 'starting' | 'listening' | 'working'

export function useDictation(onText: (text: string) => void) {
  const { connection } = useConversations()
  const { stream } = useAudioStream({ sampleRate: RATE, channels: 1, encoding: 'int16' })
  const [state, setState] = useState<State>('idle')
  const [problem, setProblem] = useState('')
  const finish = useRef<(() => void) | null>(null)
  const present = useRef(true)
  useEffect(() => {
    present.current = true
    const watching = AppState.addEventListener('change', (next) => {
      if (next === 'background') finish.current?.()
    })
    return () => {
      present.current = false
      watching.remove()
      finish.current?.()
    }
  }, [])

  const active = () => present.current && AppState.currentState !== 'background'

  async function record() {
    await stream.start()
    try {
      if (!active()) return null
      const { uri } = await stream.startFileRecordingAsync({ format: 'wav' })
      const file = new File(uri)
      let limit: ReturnType<typeof setTimeout> | undefined
      try {
        if (!active()) {
          await stream.stopFileRecordingAsync()
          return null
        }
        await new Promise<void>((resolve) => {
          finish.current = resolve
          limit = setTimeout(resolve, LIMITS.seconds * 1000)
          setState('listening')
          haptics.lifted()
        })
        if (present.current) setState('working')
        await stream.stopFileRecordingAsync()
        if (!present.current) return null
        return await file.base64()
      } finally {
        clearTimeout(limit)
        finish.current = null
        if (file.exists) file.delete()
      }
    } finally {
      try {
        stream.stop()
      } catch {}
    }
  }

  async function start() {
    setProblem('')
    setState('starting')
    try {
      const { granted } = await requestRecordingPermissionsAsync()
      if (!active()) return
      if (!granted) {
        Alert.alert(t('No microphone access'), t('Turn it on for Expo Go in the phone settings.'), [
          { text: t('Not now'), style: 'cancel' },
          { text: t('Settings'), onPress: () => void Linking.openSettings() },
        ])
        return
      }
      const data = await record().catch(() => {
        throw new Error(t('Dictation is unavailable right now'))
      })
      if (!data || !present.current) return
      const text = await transcribe(data, connection)
      if (!present.current) return
      if (!text) throw new Error(t('No speech was recognized'))
      onText(text)
    } catch (error) {
      if (present.current) setProblem((error as Error).message)
    } finally {
      if (present.current) setState('idle')
    }
  }

  return {
    problem,
    dismiss: () => setProblem(''),
    listening: state === 'listening',
    working: state === 'working',
    holding: state !== 'idle',
    toggle: () => (state === 'idle' ? void start() : finish.current?.()),
  }
}
