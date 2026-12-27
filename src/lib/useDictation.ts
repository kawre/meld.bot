import { useEffect, useRef, useState } from 'react'
import { LIMITS } from '../../core/dictation.js'
import { t } from '../i18n/index.ts'
import { transcribe } from './api.ts'
import { encode } from './files.ts'
import { RATE, toWav } from './wav.ts'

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

type Listener = (text: string) => void
type State = 'idle' | 'starting' | 'listening' | 'working'

async function convert(recording: Blob) {
  const decoded = await new OfflineAudioContext(1, 1, RATE).decodeAudioData(await recording.arrayBuffer())
  const target = new OfflineAudioContext(1, Math.max(1, decoded.length), RATE)
  const source = target.createBufferSource()
  source.buffer = decoded
  source.connect(target.destination)
  source.start()
  return new Blob([toWav((await target.startRendering()).getChannelData(0), RATE)], { type: 'audio/wav' })
}

const reasonOf = (error: unknown) => {
  const { name } = error as Error
  if (name === 'NotAllowedError') return t('Allow microphone access in the browser settings')
  if (name === 'NotFoundError') return t('No microphone was found')
  return t('Dictation is unavailable right now')
}

function useRecording(onText: Listener, onError: Listener) {
  const [state, setState] = useState<State>('idle')
  const recorder = useRef<MediaRecorder | null>(null)
  const present = useRef(true)
  useEffect(() => {
    present.current = true
    return () => {
      present.current = false
      if (recorder.current?.state === 'recording') recorder.current.stop()
    }
  }, [])

  async function record() {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true } })
    const release = () => stream.getTracks().forEach((track) => track.stop())
    if (!present.current) {
      release()
      return null
    }
    try {
      const engine = new MediaRecorder(stream)
      const pieces: Blob[] = []
      const done = new Promise<Blob>((resolve, reject) => {
        engine.ondataavailable = ({ data }) => void pieces.push(data)
        engine.onstop = () => {
          if (present.current) setState('working')
          resolve(new Blob(pieces, { type: engine.mimeType }))
        }
        engine.onerror = () => reject(new Error())
      })
      engine.start()
      recorder.current = engine
      setState('listening')
      const limit = setTimeout(() => engine.state === 'recording' && engine.stop(), LIMITS.seconds * 1000)
      return await done.finally(() => clearTimeout(limit))
    } finally {
      recorder.current = null
      release()
    }
  }

  async function start() {
    if (!navigator.mediaDevices) return onError(t('The microphone works only over HTTPS. Open Meldbot at an address that starts with https://.'))
    setState('starting')
    try {
      const wav = await record().then((recording) => (recording && present.current ? convert(recording) : null)).catch((error) => {
        throw new Error(reasonOf(error))
      })
      if (!wav) return
      const text = await transcribe(await encode(wav))
      if (!present.current) return
      if (text) onText(text)
      else onError(t('No speech was recognized'))
    } catch (error) {
      if (present.current) onError((error as Error).message)
    } finally {
      if (present.current) setState('idle')
    }
  }

  function toggle() {
    if (state === 'idle') void start()
    else if (recorder.current?.state === 'recording') recorder.current.stop()
  }

  return { supported: true, listening: state === 'listening', working: state === 'working', holding: state !== 'idle', toggle }
}

export function useDictation(service: boolean, onText: Listener, onError: Listener) {
  const recording = useRecording(onText, onError)
  const recognition = useRecognition(onText, onError)
  return service || recording.holding ? recording : recognition
}

function useRecognition(onText: Listener, onError: Listener) {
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
      else if (error === 'no-speech') onError(t('No speech was recognized'))
      else if (error !== 'aborted') onError(t('Dictation is unavailable right now'))
    }
    engine.onend = () => {
      current.current = null
      setListening(false)
    }
    current.current = engine
    engine.start()
    setListening(true)
  }

  return { supported: Boolean(Engine), listening, working: false, holding: false, toggle }
}
