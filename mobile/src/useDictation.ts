import { requestRecordingPermissionsAsync, useAudioStream } from 'expo-audio'
import { File } from 'expo-file-system'
import { useEffect, useRef, useState } from 'react'
import { Alert, AppState, Linking } from 'react-native'
import { LIMITS } from '../../core/dictation'
import { t } from '../../src/i18n'
import { transcribe } from '../../src/lib/api'
import { voiceLevel } from '../../src/lib/dictation'
import { useDictationSession } from '../../src/lib/useDictationStatus'
import { RATE } from '../../src/lib/wav'
import { useConversations } from './chats'
import { haptics } from './haptics'

export function useDictation(onText: (text: string) => void, slot: string, onSend: () => void) {
  const { connection } = useConversations()
  const session = useDictationSession(slot, onSend)
  const level = useRef<number | null>(null)
  const { stream } = useAudioStream({
    sampleRate: RATE, channels: 1, encoding: 'int16',
    onBuffer: ({ data }) => {
      level.current = Math.max(level.current ?? 0, voiceLevel(new Int16Array(data)))
    },
  })
  const [problem, setProblem] = useState('')
  const present = useRef(true)
  useEffect(() => {
    present.current = true
    const watching = AppState.addEventListener('change', (next) => {
      if (next === 'background') session.stop()
    })
    return () => {
      present.current = false
      watching.remove()
      session.stop()
    }
  }, [])

  const active = () => present.current && AppState.currentState !== 'background'

  async function record() {
    level.current = null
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
          session.listen(resolve)
          limit = setTimeout(() => session.stop(), LIMITS.seconds * 1000)
          haptics.lifted()
        })
        const { duration } = await stream.stopFileRecordingAsync()
        if (!present.current || duration <= 0) return null
        return await file.base64()
      } finally {
        clearTimeout(limit)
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
    session.start()
    let recognized = false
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
      if (!present.current) return
      const text = data ? (await transcribe(data, connection)).trim() : ''
      if (!present.current) return
      if (!text) throw new Error(t('No speech was recognized'))
      recognized = true
      onText(text)
    } catch (error) {
      if (present.current) setProblem((error as Error).message)
    } finally {
      if (present.current) session.complete(recognized)
    }
  }

  return {
    problem,
    dismiss: () => setProblem(''),
    ...session,
    level,
    toggle: () => (session.holding ? session.stop() : void start()),
  }
}
