import { useEffect, useRef, type RefObject } from 'react'
import { LIMITS } from '../../core/dictation.js'
import { t } from '../i18n/index.ts'
import { transcribe } from './api.ts'
import { voiceLevel } from './dictation.ts'
import { useDictationSession } from './useDictationStatus.ts'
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

function monitor(stream: MediaStream, level: RefObject<number | null>) {
  let context: AudioContext | undefined
  let timer: ReturnType<typeof setInterval> | undefined
  const close = () => {
    clearInterval(timer)
    level.current = null
    void context?.close().catch(() => {})
  }
  try {
    context = new AudioContext()
    const analyser = context.createAnalyser()
    context.createMediaStreamSource(stream).connect(analyser)
    const samples = new Float32Array(analyser.fftSize)
    void context.resume().catch(close)
    timer = setInterval(() => {
      if (context?.state !== 'running') return
      analyser.getFloatTimeDomainData(samples)
      level.current = Math.max(level.current ?? 0, voiceLevel(samples))
    }, 40)
  } catch {
    close()
  }
  return close
}

export function useDictation(service: boolean, onText: Listener, onError: Listener, slot: string | undefined, onSend: () => void) {
  const session = useDictationSession(slot, onSend)
  const level = useRef<number | null>(null)
  const recognition = useRef<Recognition | null>(null)
  const recorder = useRef<MediaRecorder | null>(null)
  const present = useRef(true)
  useEffect(() => {
    present.current = true
    return () => {
      present.current = false
      recognition.current?.abort()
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
          if (present.current) session.stop()
          resolve(new Blob(pieces, { type: engine.mimeType }))
        }
        engine.onerror = () => reject(new Error())
      })
      engine.start()
      recorder.current = engine
      session.listen(() => {
        if (engine.state === 'recording') engine.stop()
      })
      const limit = setTimeout(() => session.stop(), LIMITS.seconds * 1000)
      return await done.finally(() => clearTimeout(limit))
    } finally {
      recorder.current = null
      release()
    }
  }

  async function start() {
    if (!navigator.mediaDevices) return onError(t('The microphone works only over HTTPS. Open Meldbot at an address that starts with https://.'))
    session.start()
    let recognized = false
    try {
      const wav = await record().then((recording) => (recording?.size && present.current ? convert(recording) : null)).catch((error) => {
        throw new Error(reasonOf(error))
      })
      const text = wav ? (await transcribe(await encode(wav))).trim() : ''
      if (!present.current) return
      recognized = Boolean(text)
      if (text) onText(text)
      else onError(t('No speech was recognized'))
    } catch (error) {
      if (present.current) onError((error as Error).message)
    } finally {
      if (present.current) session.complete(recognized)
    }
  }

  function recognize() {
    if (!Engine) return
    const engine = new Engine()
    let recognized = false
    let failed = false
    engine.lang = navigator.language
    engine.continuous = true
    engine.onresult = ({ resultIndex, results }) => {
      if (!present.current || failed) return
      for (let i = resultIndex; i < results.length; i++) {
        const text = results[i][0].transcript.trim()
        if (!results[i].isFinal || !text) continue
        recognized = true
        onText(text)
      }
    }
    engine.onerror = ({ error }) => {
      failed = true
      if (!present.current) return
      if (error === 'not-allowed') onError(t('Allow microphone access in the browser settings'))
      else if (error === 'no-speech') onError(t('No speech was recognized'))
      else if (error !== 'aborted') onError(t('Dictation is unavailable right now'))
    }
    engine.onend = () => {
      recognition.current = null
      if (!present.current) return
      if (!recognized && !failed) onError(t('No speech was recognized'))
      session.complete(recognized && !failed)
    }
    try {
      engine.start()
    } catch (error) {
      return onError(reasonOf(error))
    }
    recognition.current = engine
    session.start()
    session.listen(() => engine.stop())
  }

  useEffect(() => {
    if (!session.listening || !window.AudioContext || !navigator.mediaDevices) return
    if (recorder.current) return monitor(recorder.current.stream, level)
    if (matchMedia('(pointer: coarse)').matches) return
    let disposed = false
    let release: (() => void) | undefined
    void navigator.mediaDevices.getUserMedia({ audio: true }).then((stream) => {
      const stop = () => stream.getTracks().forEach((track) => track.stop())
      if (disposed) return stop()
      const close = monitor(stream, level)
      release = () => {
        close()
        stop()
      }
    }).catch(() => {})
    return () => {
      disposed = true
      release?.()
    }
  }, [session.listening])

  function toggle() {
    if (session.holding) session.stop()
    else if (service) void start()
    else recognize()
  }

  return { ...session, level, supported: service || Boolean(Engine) || session.holding, toggle }
}
