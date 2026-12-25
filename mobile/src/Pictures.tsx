import { useEffect, useState } from 'react'
import { Image, StyleSheet, useWindowDimensions, View } from 'react-native'
import { radius, side } from '../../src/design/tokens'
import { t } from '../../src/i18n'
import { ApiError, getImage } from '../../src/lib/api'
import { bufferToDataUrl, cardOffset, fit, isRemovedImage, isViewableImage, siteOf, stackSize, stepIndex } from '../../src/lib/pictures'
import type { Attachment } from '../../src/types'
import { session } from './connection'
import { colors } from './theme'
import { Button } from './ui/Button'
import { Held } from './ui/Held'
import type { HeldAction } from './ui/held-types'
import { Icon } from './ui/Icon'
import { Label } from './ui/Label'
import { Overlay } from './ui/Overlay'
import { Press } from './ui/Press'
import { Round } from './ui/Round'
import { Spinner } from './ui/Spinner'

type CachedImage = { status: 'ready'; src: string } | { status: 'removed' }
type ImageState = CachedImage | { status: 'loading' } | { status: 'error'; error: string }

const cachedImages = new Map<string, CachedImage>()
const inflightImages = new Map<string, Promise<ImageState>>()

function fetchStoredImage(id: string): Promise<ImageState> {
  const cached = cachedImages.get(id)
  if (cached) return Promise.resolve(cached)
  const pending = inflightImages.get(id)
  if (pending) return pending
  const work = getImage(id, undefined, session.read()?.connection)
    .then(({ data, type }): ImageState => {
      const result: CachedImage = { status: 'ready', src: bufferToDataUrl(data, type) }
      cachedImages.set(id, result)
      return result
    })
    .catch((error: unknown): ImageState => {
      if (error instanceof ApiError && error.code === 'not-found') {
        const removed: CachedImage = { status: 'removed' }
        cachedImages.set(id, removed)
        return removed
      }
      return { status: 'error', error: error instanceof Error ? error.message : t('Could not load the image.') }
    })
    .finally(() => {
      inflightImages.delete(id)
    })
  inflightImages.set(id, work)
  return work
}

function usePicture(file: Attachment) {
  const [attempt, setAttempt] = useState(0)
  const initial = (): ImageState => {
    if (isRemovedImage(file)) return { status: 'removed' }
    if (file.data.startsWith('data:image/')) return { status: 'ready', src: file.data }
    if (file.image) return cachedImages.get(file.image) ?? { status: 'loading' }
    return { status: 'loading' }
  }
  const [state, setState] = useState<ImageState>(initial)

  useEffect(() => {
    if (isRemovedImage(file)) {
      setState({ status: 'removed' })
      return
    }
    if (file.data.startsWith('data:image/')) {
      setState({ status: 'ready', src: file.data })
      return
    }
    if (!file.image) return
    const known = cachedImages.get(file.image)
    if (known) {
      setState(known)
      return
    }
    let active = true
    setState({ status: 'loading' })
    void fetchStoredImage(file.image).then((next) => {
      if (active) setState(next)
    })
    return () => {
      active = false
    }
  }, [file.data, file.image, file.state, attempt])

  return { state, retry: () => setAttempt((count) => count + 1) }
}

type Props = {
  files: Attachment[]
  caption?: string
  /** What a long press on a picture offers. */
  actions: HeldAction[]
  /** Asks the server for the picture at this position. Missing in the list preview. */
  onLoad?(index: number): Promise<unknown>
}

/** Pictures an agent shows. They come from the server together with the message, never from the web. */
export function Pictures({ files, caption, actions, onLoad }: Props) {
  const [open, setOpen] = useState<number | null>(null)
  const viewable = files.filter((file) => file.data.startsWith('data:image/') || isViewableImage(file))
  const seats = files.map((file, index) => ({ file, index })).filter(({ file }) => !viewable.includes(file))
  const stacked = viewable.length > 1
  const preview = viewable.slice(0, 4)

  return (
    <View style={styles.all}>
      {stacked ? (
        <View style={[styles.stack, stackSize(viewable[0], { width: 252, height: 220 })]}>
          {[...preview].reverse().map((file, revIndex) => {
            const position = preview.length - 1 - revIndex
            const { rotate, x, y, scale, zIndex } = cardOffset(position, preview.length)
            const card = (
              <View style={styles.cardInner}>
                <CardBody file={file} compact />
                {position === 0 && (
                  <View style={styles.badge}>
                    <Label kind="caption1">1 / {viewable.length}</Label>
                  </View>
                )}
              </View>
            )
            const style = [
              styles.card,
              {
                zIndex,
                transform: [
                  { translateX: x },
                  { translateY: y },
                  { rotate: `${rotate}deg` },
                  { scale },
                ],
              },
            ]
            return (
              <View key={position} style={style}>
                {actions.length > 0 && position === 0 ? (
                  <Held style={styles.cardPress} label={t('Open images ({count})', { count: viewable.length })} actions={actions} onPress={() => setOpen(position)}>
                    {card}
                  </Held>
                ) : (
                  <Press style={styles.cardPress} label={t('Open images ({count})', { count: viewable.length })} onPress={() => setOpen(position)}>
                    {card}
                  </Press>
                )}
              </View>
            )
          })}
        </View>
      ) : (
        viewable.map((file, index) => (
          <SinglePicture key={index} file={file} actions={actions} onOpen={() => setOpen(index)} />
        ))
      )}
      {seats.map(({ file, index }) => (
        <Seat key={index} file={file} onLoad={onLoad && (() => onLoad(index))} />
      ))}
      {open !== null && viewable.length > 0 && (
        <PictureModal
          files={viewable}
          index={Math.min(open, viewable.length - 1)}
          caption={caption}
          onChange={setOpen}
          onClose={() => setOpen(null)}
        />
      )}
    </View>
  )
}

function SinglePicture({ file, actions, onOpen }: { file: Attachment; actions: HeldAction[]; onOpen(): void }) {
  const { state, retry } = usePicture(file)
  const window = useWindowDimensions()
  const room = (window.width - 2 * side) * 0.84
  const size = fit(file, { width: room, height: Math.min(360, window.height * 0.5) })
  if (state.status === 'removed') {
    return (
      <Press label={t('Image removed')} onPress={onOpen}>
        <RemovedCard name={file.name} />
      </Press>
    )
  }
  if (state.status === 'loading') {
    return <View style={[styles.seat, styles.waiting]}><Spinner size="large" label={t('Loading the picture')} /></View>
  }
  if (state.status === 'error') {
    return (
      <View style={styles.seat}>
        <Label kind="headline">{file.name || t('Image')}</Label>
        <Label kind="footnote" muted accessibilityRole="alert">{state.error}</Label>
        <Button kind="soft" size="small" label={t('Retry')} style={styles.button} onPress={retry} />
      </View>
    )
  }
  const picture = <Image source={{ uri: state.src }} resizeMode="contain" style={[styles.picture, size]} />
  return actions.length > 0
    ? <Held style={undefined} label={file.name} actions={actions} onPress={onOpen}>{picture}</Held>
    : <Press label={file.name} accessibilityHint={t('Enlarge the view')} onPress={onOpen}>{picture}</Press>
}

function CardBody({ file, compact }: { file: Attachment; compact?: boolean }) {
  const { state } = usePicture(file)
  if (state.status === 'removed') return <RemovedCard name={file.name} compact={compact} />
  if (state.status === 'loading') return <View style={styles.cardState}><Spinner size="large" label={t('Loading the picture')} /></View>
  if (state.status === 'error') return <View style={styles.cardState}><Label kind="footnote" muted>{state.error}</Label></View>
  return <Image source={{ uri: state.src }} resizeMode="cover" style={styles.cardImage} />
}

function RemovedCard({ name, compact }: { name?: string; compact?: boolean }) {
  return (
    <View style={[styles.removed, compact && styles.removedCompact]}>
      <Icon name="info" size={compact ? 18 : 22} color={colors.muted} />
      <Label kind="subheadline">{t('Image removed')}</Label>
      {!compact && <Label kind="footnote" muted style={styles.centered}>{t('This image was removed from the server to save space.')}</Label>}
      {!compact && name && name !== 'Image' && <Label kind="caption1" muted style={styles.centered}>{name}</Label>}
    </View>
  )
}

function PictureModal({ files, index, caption, onChange, onClose }: {
  files: Attachment[]
  index: number
  caption?: string
  onChange(next: number): void
  onClose(): void
}) {
  const window = useWindowDimensions()
  const total = files.length
  const current = files[index] ?? files[0]
  const { state, retry } = usePicture(current)
  const whole = fit(current, { width: window.width - 2 * side, height: window.height * 0.64 })
  const title = current.name && current.name !== 'Image' ? current.name : ''
  const showCaption = Boolean(caption && caption !== title)

  return (
    <Overlay style={styles.large} onClose={onClose}>
      <View style={styles.modalBar}>
        <Label kind="subheadline" style={styles.modalCount}>
          {total > 1 ? t('Image {current} of {total}', { current: index + 1, total }) : title}
        </Label>
        <Round kind="floating" size="medium" icon="close" label={t('Close')} onPress={onClose} />
      </View>
      <View style={styles.modalStage}>
        {state.status === 'ready' ? (
          <Image source={{ uri: state.src }} resizeMode="contain" accessible accessibilityLabel={current.name} style={[styles.whole, whole]} />
        ) : state.status === 'removed' ? (
          <RemovedCard name={current.name} />
        ) : state.status === 'error' ? (
          <View style={styles.seat}>
            <Label kind="headline">{current.name || t('Image')}</Label>
            <Label kind="footnote" muted accessibilityRole="alert">{state.error}</Label>
            <Button kind="soft" size="small" label={t('Retry')} style={styles.button} onPress={retry} />
          </View>
        ) : (
          <Spinner size="large" label={t('Loading the picture')} />
        )}
      </View>
      <View style={styles.modalFoot}>
        {total > 1 && title ? <Label kind="subheadline" style={styles.centered}>{title}</Label> : null}
        {showCaption ? <Label kind="footnote" muted style={styles.centered}>{caption}</Label> : null}
        {total > 1 && (
          <View style={styles.modalNav}>
            <Round kind="floating" size="medium" icon="chevronLeft" label={t('Previous image')} onPress={() => onChange(stepIndex(index, -1, total))} />
            <View style={styles.dots}>
              {files.map((_, at) => (
                <Press
                  key={at}
                  label={t('Image {current} of {total}', { current: at + 1, total })}
                  style={[styles.dot, at === index && styles.dotActive]}
                  onPress={() => onChange(at)}
                />
              ))}
            </View>
            <Round kind="floating" size="medium" icon="chevronRight" label={t('Next image')} onPress={() => onChange(stepIndex(index, 1, total))} />
          </View>
        )}
      </View>
    </Overlay>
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
  stack: { marginTop: 4, marginRight: 16, marginBottom: 12 },
  card: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, borderRadius: ROUND, borderCurve: 'continuous', borderWidth: 1, borderColor: colors.edge, overflow: 'hidden', backgroundColor: colors.raised },
  cardPress: { flex: 1 },
  cardInner: { flex: 1 },
  cardImage: { width: '100%', height: '100%', backgroundColor: colors.white },
  cardState: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 12 },
  badge: { position: 'absolute', right: 10, bottom: 10, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999, backgroundColor: colors.raised, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.edge },
  picture: { borderRadius: ROUND, borderCurve: 'continuous', backgroundColor: colors.white },
  removed: { alignItems: 'center', justifyContent: 'center', gap: 4, width: 240, minHeight: 140, padding: 16, borderRadius: ROUND, borderCurve: 'continuous', backgroundColor: colors.raised, borderWidth: 1, borderColor: colors.edge },
  removedCompact: { width: '100%', height: '100%', minHeight: 0, borderRadius: 0, borderWidth: 0 },
  centered: { textAlign: 'center' },
  whole: { borderRadius: radius.small, borderCurve: 'continuous', backgroundColor: colors.white },
  large: { justifyContent: 'space-between', paddingHorizontal: side, paddingVertical: 48 },
  modalBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  modalCount: { flex: 1 },
  modalStage: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  modalFoot: { alignItems: 'center', gap: 10 },
  modalNav: { flexDirection: 'row', alignItems: 'center', gap: 16 },
  dots: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.edge },
  dotActive: { width: 10, height: 10, borderRadius: 5, backgroundColor: colors.ink },
  seat: { justifyContent: 'center', gap: 2, width: 260, maxWidth: '100%', minHeight: 150, padding: 14, borderRadius: ROUND, borderCurve: 'continuous', backgroundColor: colors.raised },
  waiting: { alignItems: 'center' },
  button: { alignSelf: 'flex-start', marginTop: 10 },
})
