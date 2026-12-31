import { useEffect } from 'react'
import { t } from '../i18n/index.ts'
import { type Connection, getVoices, sampleSpeech } from './api.ts'
import { type Player, reader, useReadingOf } from './speech.ts'
import { useOffer } from './useOffer.ts'

const SAMPLE = 'voice-sample'

export function useVoices(saved: string, shared: string, online: boolean, to?: Connection) {
  const { offer, ...rest } = useOffer(getVoices, saved, { online, fallback: shared, to })
  return { ...rest, voices: offer?.voices ?? [], models: offer?.models ?? [], empty: offer?.voices.length === 0 }
}

export type Voices = ReturnType<typeof useVoices>

/** Plays a short text with settings that may not be saved yet. */
export function useVoiceSample(player: Player, settings: { url: string; key: string; model: string; voice: string }, to?: Connection) {
  const reading = useReadingOf(SAMPLE)
  const { url, key, model, voice } = settings
  useEffect(() => () => {
    if (reader.read()?.id === SAMPLE) reader.stop()
  }, [url, key, model, voice])
  return {
    loading: reading?.state === 'loading',
    playing: reading?.state === 'playing',
    problem: reading?.state === 'failed' ? reading.problem : '',
    start: () => void reader.start(SAMPLE, t('Hi! This is how I read your messages. The meeting starts at 10:30, so there is still time for a cup of tea. Shall I remind you?'), player, (text) => sampleSpeech({ ...settings, text }, to)),
    stop: reader.stop,
  }
}
