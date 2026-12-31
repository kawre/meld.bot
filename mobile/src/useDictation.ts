import { requestRecordingPermissionsAsync, useAudioStream } from 'expo-audio'
import { File } from 'expo-file-system'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Alert, AppState, Linking } from 'react-native'
import { LIMITS } from '../../core/dictation'
import { t } from '../../src/i18n'
import { sendSpeech, transcribe } from '../../src/lib/api'
import { voiceLevel } from '../../src/lib/dictation'
import { newId } from '../../src/lib/ids'
import { liveDictation, type LiveDictation } from '../../src/lib/liveDictation'
import { useDictationSession } from '../../src/lib/useDictationStatus'
import { RATE, toSamples } from '../../src/lib/wav'
import { useConversations } from './chats'
import { haptics } from './haptics'

export function useDictation(onText: (text: string, before: string) => void, onDiscard: (text: string) => void, slot: string, onSend: () => void) {
  const { connection } = useConversations()
  const session = useDictationSession(slot, onSend)
  const level = useRef<number | null>(null)
  const live = useRef<{ speech: LiveDictation; convert?: ReturnType<typeof toSamples> } | null>(null)
  const { stream } = useAudioStream({
    sampleRate: RATE, channels: 1, encoding: 'int16',
    onBuffer: ({ data, sampleRate, channels }) => {
      const sound = new Int16Array(data)
      level.current = Math.max(level.current ?? 0, voiceLevel(sound))
      if (!live.current) return
      live.current.convert ??= toSamples(sampleRate, channels)
      live.current.speech.push(live.current.convert(sound))
    },
  })
  const [problem, setProblem] = useState('')
  const current = useRef<AbortController | null>(null)
  const recording = useRef<Promise<string | null>>(Promise.resolve(null))
  useEffect(() => {
    const watching = AppState.addEventListener('change', (next) => {
      if (next === 'background') session.stop()
    })
    return () => watching.remove()
  }, [])
  useLayoutEffect(() => () => {
    setProblem('')
    if (!current.current) return
    current.current.abort()
    current.current = null
    session.stop()
    session.complete(false)
  }, [slot])

  const active = (signal: AbortSignal) => !signal.aborted && AppState.currentState !== 'background'

  async function record(signal: AbortSignal, speech: LiveDictation) {
    if (!active(signal)) return null
    level.current = null
    await stream.start()
    try {
      if (!active(signal)) return null
      const { uri } = await stream.startFileRecordingAsync({ format: 'wav' })
      const file = new File(uri)
      let limit: ReturnType<typeof setTimeout> | undefined
      try {
        if (!active(signal)) {
          await stream.stopFileRecordingAsync()
          return null
        }
        await new Promise<void>((resolve) => {
          session.listen(resolve)
          live.current = { speech }
          limit = setTimeout(() => session.stop(), LIMITS.seconds * 1000)
          haptics.lifted()
        })
        const { duration } = await stream.stopFileRecordingAsync()
        if (signal.aborted || duration <= 0) return null
        return await file.base64()
      } finally {
        clearTimeout(limit)
        live.current = null
        speech.stop()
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
    const { signal } = (current.current = new AbortController())
    session.start()
    let recognized = false
    let heard = ''
    const show = (text: string) => {
      onText(text, heard)
      heard = text
    }
    const speech = liveDictation({ id: newId(), send: (chunk) => sendSpeech(chunk, connection), onText: show })
    signal.addEventListener('abort', () => {
      speech.stop()
      if (heard) onDiscard(heard)
    })
    try {
      const { granted } = await requestRecordingPermissionsAsync()
      if (!active(signal)) return
      if (!granted) {
        Alert.alert(t('No microphone access'), t('Turn it on for Expo Go in the phone settings.'), [
          { text: t('Not now'), style: 'cancel' },
          { text: t('Settings'), onPress: () => void Linking.openSettings() },
        ])
        return
      }
      recording.current = recording.current.catch(() => null).then(() => record(signal, speech))
      const data = await recording.current.catch(() => {
        throw new Error(t('Dictation is unavailable right now'))
      })
      if (signal.aborted) return
      const text = data ? (await transcribe(data, connection)).trim() : ''
      if (signal.aborted) return
      if (text) show(text)
      if (!heard) throw new Error(t('No speech was recognized'))
      recognized = true
    } catch (error) {
      if (!signal.aborted) setProblem((error as Error).message)
    } finally {
      if (!signal.aborted) {
        current.current = null
        session.complete(recognized)
      }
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
