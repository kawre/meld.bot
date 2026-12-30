import { locale, t } from '../i18n/index.ts'
import type { Player } from './speech.ts'
import { RATE, toWav } from './wav.ts'

const VOICE_PATIENCE = 6000
let audio: HTMLAudioElement | undefined
let silence: string | undefined
// Chrome forgets an utterance nobody holds, and then it never says that it ended.
let spoken: SpeechSynthesisUtterance | undefined

const noVoice = () => new Error(t('This device has no voice of its own. Set up reading aloud in the server settings.'))
const element = () => (audio ??= new Audio())

export const webPlayer: Player = {
  unlock() {
    silence ??= URL.createObjectURL(new Blob([toWav(new Float32Array(RATE / 20), RATE)], { type: 'audio/wav' }))
    const player = element()
    player.src = silence
    void player.play().catch(() => {})
  },
  play({ data, type }, signal, onStart) {
    const player = element()
    const url = URL.createObjectURL(new Blob([Uint8Array.from(atob(data), (sign) => sign.charCodeAt(0))], { type }))
    return new Promise<void>((resolve, reject) => {
      const fail = () => reject(new Error(t('This sound cannot be played')))
      signal.addEventListener('abort', () => {
        player.pause()
        resolve()
      }, { once: true })
      player.onended = () => resolve()
      player.onerror = fail
      player.src = url
      player.play().then(onStart, fail)
    }).finally(() => {
      player.onended = null
      player.onerror = null
      URL.revokeObjectURL(url)
    })
  },
  say(text, signal, onStart) {
    if (!('speechSynthesis' in window)) return Promise.reject(noVoice())
    const { speechSynthesis } = window
    let patience: ReturnType<typeof setTimeout> | undefined
    return new Promise<void>((resolve, reject) => {
      const utterance = new SpeechSynthesisUtterance(text)
      spoken = utterance
      utterance.lang = locale()
      utterance.onstart = () => {
        clearTimeout(patience)
        onStart()
      }
      utterance.onend = () => resolve()
      utterance.onerror = () => reject(noVoice())
      patience = setTimeout(() => {
        reject(noVoice())
        speechSynthesis.cancel()
      }, VOICE_PATIENCE)
      signal.addEventListener('abort', () => {
        resolve()
        speechSynthesis.cancel()
      }, { once: true })
      speechSynthesis.speak(utterance)
    }).finally(() => {
      clearTimeout(patience)
      if (spoken?.text === text) spoken = undefined
    })
  },
}
