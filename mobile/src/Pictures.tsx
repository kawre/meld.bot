import { useState } from 'react'
import { Image, StyleSheet, useWindowDimensions, View } from 'react-native'
import { radius, side } from '../../src/design/tokens'
import { t } from '../../src/i18n'
import { fit, siteOf } from '../../src/lib/pictures'
import type { Attachment } from '../../src/types'
import { colors } from './theme'
import { Button } from './ui/Button'
import { Held } from './ui/Held'
import type { HeldAction } from './ui/held-types'
import { Label } from './ui/Label'
import { Overlay } from './ui/Overlay'
import { Press } from './ui/Press'
import { Spinner } from './ui/Spinner'

type Props = {
  files: Attachment[]
  /** What a long press on a picture offers. */
  actions: HeldAction[]
  /** Asks the server for the picture at this position. Missing in the list preview. */
  onLoad?(index: number): Promise<unknown>
}

/** Pictures an agent shows. They come from the server together with the message, never from the web. */
export function Pictures({ files, actions, onLoad }: Props) {
  const many = files.length > 1
  return (
    <View style={styles.all}>
      {files.map((file, index) => (
        file.data.startsWith('data:image/')
          ? <Picture key={index} file={file} actions={actions} many={many} />
          : <Seat key={index} file={file} onLoad={onLoad && (() => onLoad(index))} />
      ))}
    </View>
  )
}

function Picture({ file, actions, many }: { file: Attachment; actions: HeldAction[]; many: boolean }) {
  const [large, setLarge] = useState(false)
  const window = useWindowDimensions()
  const room = (window.width - 2 * side) * 0.84
  const size = fit(file, many ? { width: (room - GAP) / 2, height: 160 } : { width: room, height: Math.min(360, window.height * 0.5) })
  const whole = fit(file, { width: window.width - 2 * side, height: window.height * 0.8 })
  const source = { uri: file.data }
  const enlarge = () => setLarge(true)
  const picture = <Image source={source} resizeMode="contain" style={[styles.picture, size]} />
  return (
    <>
      {actions.length > 0
        ? <Held style={undefined} label={file.name} actions={actions} onPress={enlarge}>{picture}</Held>
        : <Press label={file.name} accessibilityHint={t('Enlarge the view')} onPress={enlarge}>{picture}</Press>}
      {large && (
        <Overlay style={styles.large} onClose={() => setLarge(false)}>
          <Image source={source} resizeMode="contain" accessible accessibilityLabel={file.name} style={[styles.whole, whole]} />
        </Overlay>
      )}
    </>
  )
}

/** The place of a picture that is on its way, waits for the user or did not load. */
function Seat({ file: { name, url, state }, onLoad }: { file: Attachment; onLoad?(): Promise<unknown> }) {
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState('')
  if (state === 'loading') return <View style={[styles.seat, styles.waiting]}><Spinner size="large" label={t('Loading the picture')} /></View>
  const site = siteOf(url)
  const failed = state === 'failed' || problem !== ''
  async function load() {
    setBusy(true)
    setProblem('')
    await onLoad?.().catch((error: Error) => setProblem(error.message))
    setBusy(false)
  }
  return (
    <View style={styles.seat}>
      <Label kind="headline">{name}</Label>
      <Label kind="footnote" muted accessibilityRole={failed ? 'alert' : undefined}>
        {problem || t(failed ? 'Could not load the picture from {site}.' : 'Picture from {site}', { site })}
      </Label>
      {onLoad && <Button kind="soft" size="small" label={failed ? t('Retry') : t('Show the picture')} busy={busy} style={styles.button} onPress={() => void load()} />}
    </View>
  )
}

const GAP = 6
/** The same as the bubbles. */
const ROUND = 21

const styles = StyleSheet.create({
  all: { flexDirection: 'row', flexWrap: 'wrap', gap: GAP, maxWidth: '84%' },
  // White behind it, because drawings with a clear background are usually dark.
  picture: { borderRadius: ROUND, borderCurve: 'continuous', backgroundColor: colors.white },
  whole: { borderRadius: radius.small, borderCurve: 'continuous', backgroundColor: colors.white },
  large: { alignItems: 'center', justifyContent: 'center' },
  seat: { justifyContent: 'center', gap: 2, width: 260, maxWidth: '100%', minHeight: 150, padding: 14, borderRadius: ROUND, borderCurve: 'continuous', backgroundColor: colors.raised },
  waiting: { alignItems: 'center' },
  button: { alignSelf: 'flex-start', marginTop: 10 },
})
