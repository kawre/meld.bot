import { createAudioPlayer, setAudioModeAsync } from 'expo-audio'
import { File, Paths } from 'expo-file-system'
import * as Speech from 'expo-speech'
import { StyleSheet, View } from 'react-native'
import { locale, t } from '../../src/i18n'
import { speak } from '../../src/lib/api'
import { type Player, reader, useReadingOf } from '../../src/lib/speech'
import { session } from './connection'
import { colors } from './theme'
import { Button } from './ui/Button'
import type { Command } from './ui/held-types'
import { Label } from './ui/Label'

let files = 0

/** Recording leaves the phone in a mode without sound, so this has to be set every time. */
const listenAloud = () => setAudioModeAsync({ playsInSilentMode: true, interruptionMode: 'doNotMix' }).catch(() => {})

export const player: Player = {
  async play({ data, type }, signal, onStart) {
    await listenAloud()
    if (signal.aborted) return
    const extension = /wav/.test(type) ? 'wav' : /ogg|opus/.test(type) ? 'ogg' : /aac|mp4|m4a/.test(type) ? 'm4a' : 'mp3'
    const file = new File(Paths.cache, `reading-${files++}.${extension}`)
    file.create({ overwrite: true })
    file.write(Uint8Array.from(atob(data), (sign) => sign.charCodeAt(0)))
    const audio = createAudioPlayer({ uri: file.uri })
    try {
      await new Promise<void>((resolve, reject) => {
        signal.addEventListener('abort', () => resolve(), { once: true })
        audio.addListener('playbackStatusUpdate', ({ playing, didJustFinish, error }) => {
          if (error) reject(new Error(t('This sound cannot be played')))
          else if (didJustFinish) resolve()
          else if (playing) onStart()
        })
        audio.play()
      })
    } finally {
      audio.pause()
      audio.remove()
      if (file.exists) file.delete()
    }
  },
  async say(text, signal, onStart) {
    await listenAloud()
    if (signal.aborted) return
    await new Promise<void>((resolve, reject) => {
      signal.addEventListener('abort', () => {
        resolve()
        void Speech.stop()
      }, { once: true })
      Speech.speak(text, {
        language: locale(),
        onStart,
        onDone: () => resolve(),
        onStopped: () => resolve(),
        onError: () => reject(new Error(t('This device has no voice of its own. Set up reading aloud in the server settings.'))),
      })
    })
  },
}

function start(id: string, text: string) {
  const open = session.read()
  const service = open?.mirror.read().status?.speech
  void reader.start(id, text, player, service ? (part) => speak(part, open?.connection) : undefined)
}

export function useReadAloud(id: string, text: string): Command {
  const reading = useReadingOf(id)
  return reading && reading.state !== 'failed'
    ? { title: t('Stop reading'), icon: 'stop', onPress: reader.stop }
    : { title: t('Read aloud'), icon: 'speaker', onPress: () => start(id, text) }
}

/** Under the message being read, because the menu with its actions is hidden. */
export function ReadingState({ id }: { id: string }) {
  const reading = useReadingOf(id)
  if (!reading) return null
  return (
    <View style={styles.state} accessibilityLiveRegion="polite">
      {reading.state === 'failed'
        ? <Label accessibilityRole="alert" kind="footnote" style={styles.problem}>{reading.problem}</Label>
        : reading.state === 'loading'
          ? <Button kind="raised" size="small" icon="speaker" label={t('Preparing the voice…')} about={t('Stop reading')} hitSlop={6} onPress={reader.stop} />
          : <Button kind="raised" size="small" icon="stop" label={t('Stop reading')} hitSlop={6} onPress={reader.stop} />}
    </View>
  )
}

const styles = StyleSheet.create({
  state: { flexDirection: 'row', marginTop: 6 },
  problem: { flexShrink: 1, color: colors.error },
})
