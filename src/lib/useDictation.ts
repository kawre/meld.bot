import { useEffect, useLayoutEffect, useRef, type RefObject } from 'react'
import { LIMITS } from '../../core/dictation.js'
import { t } from '../i18n/index.ts'
import { sendSpeech, transcribe } from './api.ts'
import { voiceLevel } from './dictation.ts'
import { useDictationSession } from './useDictationStatus.ts'
import { encode } from './files.ts'
import { newId } from './ids.ts'
import { liveDictation, type LiveDictation } from './liveDictation.ts'
import { addSpoken, RATE, toSamples, toWav } from './wav.ts'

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
type Hearer = (text: string, before: string) => void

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

async function tap(stream: MediaStream, live: LiveDictation, signal: AbortSignal) {
  const context = new AudioContext()
  const close = () => void context.close().catch(() => {})
  try {
    await context.audioWorklet.addModule('/dictation-worklet.js')
    if (signal.aborted) return close()
    signal.addEventListener('abort', close)
    const node = new AudioWorkletNode(context, 'dictation-tap', { numberOfOutputs: 0 })
    const convert = toSamples(context.sampleRate)
    node.port.onmessage = ({ data }) => live.push(convert(data))
    context.createMediaStreamSource(stream).connect(node)
    await context.resume()
  } catch {
    close()
  }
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

export function useDictation(service: boolean, onText: Hearer, onDiscard: Listener, onError: Listener, slot: string | undefined, onSend: () => void) {
  const session = useDictationSession(slot, onSend)
  const level = useRef<number | null>(null)
  const recorder = useRef<MediaRecorder | null>(null)
  const current = useRef<AbortController | null>(null)
  useLayoutEffect(() => () => {
    if (!current.current) return
    current.current.abort()
    current.current = null
    session.complete(false)
  }, [slot])

  function begin() {
    current.current = new AbortController()
    session.start()
    return current.current.signal
  }

  function finish(recognized: boolean) {
    current.current = null
    session.complete(recognized)
  }

  async function record(signal: AbortSignal, live: LiveDictation) {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true } })
    const release = () => stream.getTracks().forEach((track) => track.stop())
    if (signal.aborted) {
      release()
      return null
    }
    const over = new AbortController()
    try {
      const engine = new MediaRecorder(stream)
      const pieces: Blob[] = []
      const done = new Promise<Blob>((resolve, reject) => {
        engine.ondataavailable = ({ data }) => void pieces.push(data)
        engine.onstop = () => {
          if (!signal.aborted) session.stop()
          resolve(new Blob(pieces, { type: engine.mimeType }))
        }
        engine.onerror = () => reject(new Error())
      })
      engine.start()
      recorder.current = engine
      void tap(stream, live, over.signal)
      signal.addEventListener('abort', () => {
        if (engine.state === 'recording') engine.stop()
        release()
      })
      session.listen(() => {
        if (engine.state === 'recording') engine.stop()
      })
      const limit = setTimeout(() => session.stop(), LIMITS.seconds * 1000)
      return await done.finally(() => clearTimeout(limit))
    } finally {
      over.abort()
      live.stop()
      if (recorder.current?.stream === stream) recorder.current = null
      release()
    }
  }

  async function start() {
    if (!navigator.mediaDevices) return onError(t('The microphone works only over HTTPS. Open Meldbot at an address that starts with https://.'))
    const signal = begin()
    let recognized = false
    let heard = ''
    const show = (text: string) => {
      onText(text, heard)
      heard = text
    }
    const live = liveDictation({ id: newId(), send: sendSpeech, onText: show })
    signal.addEventListener('abort', () => {
      live.stop()
      if (heard) onDiscard(heard)
    })
    try {
      const wav = await record(signal, live).then((recording) => (recording?.size && !signal.aborted ? convert(recording) : null)).catch((error) => {
        throw new Error(reasonOf(error))
      })
      if (signal.aborted) return
      const text = wav ? (await transcribe(await encode(wav))).trim() : ''
      if (signal.aborted) return
      if (text) show(text)
      recognized = Boolean(heard)
      if (!heard) onError(t('No speech was recognized'))
    } catch (error) {
      if (!signal.aborted) onError((error as Error).message)
    } finally {
      if (!signal.aborted) finish(recognized)
    }
  }

  function recognize() {
    if (!Engine) return
    const engine = new Engine()
    let heard = ''
    let failed = false
    let signal: AbortSignal | undefined
    engine.lang = navigator.language
    engine.continuous = true
    engine.onresult = ({ resultIndex, results }) => {
      if (signal?.aborted || failed) return
      for (let i = resultIndex; i < results.length; i++) {
        const text = results[i][0].transcript.trim()
        if (!results[i].isFinal || !text) continue
        heard = addSpoken(heard, text)
        onText(text, '')
      }
    }
    engine.onerror = ({ error }) => {
      failed = true
      if (signal?.aborted) return
      if (error === 'not-allowed') onError(t('Allow microphone access in the browser settings'))
      else if (error === 'no-speech') onError(t('No speech was recognized'))
      else if (error !== 'aborted') onError(t('Dictation is unavailable right now'))
    }
    engine.onend = () => {
      if (signal?.aborted) return
      if (!heard && !failed) onError(t('No speech was recognized'))
      finish(Boolean(heard) && !failed)
    }
    try {
      engine.start()
    } catch (error) {
      return onError(reasonOf(error))
    }
    signal = begin()
    signal.addEventListener('abort', () => {
      engine.abort()
      onDiscard(heard)
    })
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
