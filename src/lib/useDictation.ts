import { useEffect, useRef, useState } from 'react'
import { t } from '../i18n/index.ts'

type Recognition = {
  lang: string
  continuous: boolean
  start(): void
  stop(): void
  abort(): void
  onresult: (event: { resultIndex: number; results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void
  onerror: (event: { error: string }) => void
  onend: () => void
}

const { SpeechRecognition, webkitSpeechRecognition } = window as unknown as Record<string, (new () => Recognition) | undefined>
// Electron has this interface, but without a speech recognition service.
const Engine = window.desktop ? undefined : (SpeechRecognition ?? webkitSpeechRecognition)

export function useDictation(onText: (text: string) => void, onError: (text: string) => void) {
  const [listening, setListening] = useState(false)
  const current = useRef<Recognition | null>(null)
  useEffect(() => () => current.current?.abort(), [])

  function toggle() {
    if (!Engine) return
    if (current.current) return current.current.stop()
    const engine = new Engine()
    engine.lang = navigator.language
    engine.continuous = true
    engine.onresult = ({ resultIndex, results }) => {
      for (let i = resultIndex; i < results.length; i++) if (results[i].isFinal) onText(results[i][0].transcript.trim())
    }
    engine.onerror = ({ error }) => {
      if (error === 'not-allowed') onError(t('Allow microphone access in the browser settings'))
      else if (error !== 'aborted' && error !== 'no-speech') onError(t('Dictation is unavailable right now'))
    }
    engine.onend = () => {
      current.current = null
      setListening(false)
    }
    current.current = engine
    engine.start()
    setListening(true)
  }

  return { supported: Boolean(Engine), listening, toggle }
}
