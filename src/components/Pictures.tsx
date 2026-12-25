import { useEffect, useState, type ComponentProps, type CSSProperties } from 'react'
import { t } from '../i18n'
import { ApiError, getImage } from '../lib/api'
import { cardOffset, isRemovedImage, isViewableImage, siteOf, stackSize, stepIndex } from '../lib/pictures'
import type { Attachment } from '../types'
import { Button } from '../ui/Button'
import { Icon } from '../ui/Icon'
import { Press } from '../ui/Press'
import { Round } from '../ui/Round'
import { Sheet } from '../ui/Sheet'
import { Spinner } from '../ui/Spinner'

type CachedImage = { status: 'ready'; src: string } | { status: 'removed' }
type ImageState = CachedImage | { status: 'loading' } | { status: 'error'; error: string }

const cachedImages = new Map<string, CachedImage>()
const inflightImages = new Map<string, Promise<ImageState>>()

function fetchStoredImage(id: string): Promise<ImageState> {
  const cached = cachedImages.get(id)
  if (cached) return Promise.resolve(cached)
  const pending = inflightImages.get(id)
  if (pending) return pending
  const work = getImage(id)
    .then(({ data, type }): ImageState => {
      const result: CachedImage = { status: 'ready', src: URL.createObjectURL(new Blob([data], { type })) }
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
    if (file.data) return { status: 'ready', src: file.data }
    if (file.image) return cachedImages.get(file.image) ?? { status: 'loading' }
    return { status: 'loading' }
  }
  const [state, setState] = useState<ImageState>(initial)

  useEffect(() => {
    if (isRemovedImage(file)) {
      setState({ status: 'removed' })
      return
    }
    if (file.data) {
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

type Props = Omit<ComponentProps<'div'>, 'onLoad'> & {
  files: Attachment[]
  caption?: string
  /** Asks the server for the picture at this position. */
  onLoad(index: number): Promise<unknown>
}

/** Pictures an agent shows. They come from the server together with the message, never from the web. */
export function Pictures({ files, caption, onLoad, children, ...rest }: Props) {
  const [open, setOpen] = useState<number | null>(null)
  const viewable = files.filter(isViewableImage)
  const seats = files.map((file, index) => ({ file, index })).filter(({ file }) => !isViewableImage(file))
  const stacked = viewable.length > 1
  const preview = viewable.slice(0, 4)
  const stack = stacked ? stackSize(viewable[0], { width: 320, height: 250 }) : undefined

  return (
    <div className="pictures" {...rest} data-many={files.length > 1}>
      {stacked ? (
        <div
          className="picture-stack"
          data-count={preview.length}
          style={stack && { '--stack-width': `${stack.width}px`, aspectRatio: `${stack.width} / ${stack.height}` } as CSSProperties}
        >
          {preview.map((file, position) => {
            const { rotate, x, y, scale, zIndex } = cardOffset(position, preview.length)
            return (
              <Press
                key={position}
                className="picture-card"
                data-top={position === 0 || undefined}
                title={t('Open images ({count})', { count: viewable.length })}
                style={{
                  '--card-rotate': `${rotate}deg`,
                  '--card-x': `${x}px`,
                  '--card-y': `${y}px`,
                  '--card-scale': `${scale}`,
                  zIndex,
                } as CSSProperties}
                onPress={() => setOpen(position)}
              >
                <PictureFace file={file} stacked />
                {position === 0 && (
                  <span className="picture-count" aria-hidden="true">1 / {viewable.length}</span>
                )}
              </Press>
            )
          })}
        </div>
      ) : (
        viewable.map((file, index) => (
          <SinglePicture key={index} file={file} onOpen={() => setOpen(index)} />
        ))
      )}
      {seats.map(({ file, index }) => (
        <Seat key={index} file={file} onLoad={() => onLoad(index)} />
      ))}
      {children}
      {open !== null && viewable.length > 0 && (
        <PictureLightbox
          files={viewable}
          index={Math.min(open, viewable.length - 1)}
          caption={caption}
          onChange={setOpen}
          onClose={() => setOpen(null)}
        />
      )}
    </div>
  )
}

function SinglePicture({ file, onOpen }: { file: Attachment; onOpen(): void }) {
  const { state, retry } = usePicture(file)
  if (state.status === 'removed') {
    return (
      <Press className="picture-removed-press" title={t('Image removed')} onPress={onOpen}>
        <RemovedCard name={file.name} />
      </Press>
    )
  }
  if (state.status === 'loading') {
    return <div className="picture-seat"><Spinner size="large" label={t('Loading the picture')} /></div>
  }
  if (state.status === 'error') {
    return (
      <div className="picture-seat">
        <strong>{file.name || t('Image')}</strong>
        <small role="alert">{state.error}</small>
        <Button kind="soft" size="tiny" label={t('Retry')} onPress={retry} />
      </div>
    )
  }
  return (
    <Press className="picture" title={t('Enlarge the view')} onPress={onOpen}>
      <img src={state.src} alt={file.name} width={file.width} height={file.height} />
    </Press>
  )
}

function PictureFace({ file, stacked, large }: { file: Attachment; stacked?: boolean; large?: boolean }) {
  const { state, retry } = usePicture(file)
  if (state.status === 'removed') return <RemovedCard name={large ? undefined : file.name} compact={stacked} />
  if (state.status === 'loading') {
    return <div className={large ? 'picture-large-state' : 'picture-card-state'}><Spinner size="large" label={t('Loading the picture')} /></div>
  }
  if (state.status === 'error') {
    return (
      <div className={large ? 'picture-large-state' : 'picture-card-state'}>
        <strong>{file.name || t('Image')}</strong>
        <small role="alert">{state.error}</small>
        {large && <Button kind="soft" size="tiny" label={t('Retry')} onPress={retry} />}
      </div>
    )
  }
  return <img src={state.src} alt={file.name} width={file.width} height={file.height} />
}

function PictureThumb({ file }: { file: Attachment }) {
  const { state } = usePicture(file)
  if (state.status === 'ready') return <img src={state.src} alt={file.name} />
  if (state.status === 'removed') return <Icon name="info" size={16} />
  return <Spinner />
}

function RemovedCard({ name, compact }: { name?: string; compact?: boolean }) {
  return (
    <div className="picture-removed" data-compact={compact || undefined} role="status">
      <Icon name="info" size={compact ? 18 : 22} />
      <strong>{t('Image removed')}</strong>
      {!compact && <small>{t('This image was removed from the server to save space.')}</small>}
      {!compact && name && name !== 'Image' && <small className="picture-removed-name">{name}</small>}
    </div>
  )
}

export function PictureLightbox({ files, index, caption, onChange, onClose }: {
  files: Attachment[]
  index: number
  caption?: string
  onChange(next: number): void
  onClose(): void
}) {
  const total = files.length
  const current = files[index] ?? files[0]
  const title = current?.name && current.name !== 'Image' ? current.name : t('Image')
  const showCaption = Boolean(caption && caption !== title)

  useEffect(() => {
    if (total <= 1) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'ArrowLeft') {
        event.preventDefault()
        onChange(stepIndex(index, -1, total))
      } else if (event.key === 'ArrowRight') {
        event.preventDefault()
        onChange(stepIndex(index, 1, total))
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [index, total, onChange])

  if (!current) return null
  return (
    <Sheet wide title={title} onClose={onClose}>
      <div className="picture-lightbox" data-many={total > 1}>
        <div className="picture-large">
          <PictureFace key={index} file={current} large />
        </div>
        {showCaption && <p className="picture-lightbox-caption">{caption}</p>}
        {total > 1 && (
          <>
            <Round
              className="picture-previous"
              kind="floating"
              size="large"
              icon="chevronLeft"
              label={t('Previous image')}
              onPress={() => onChange(stepIndex(index, -1, total))}
            />
            <div className="picture-lightbox-foot">
              <span className="picture-lightbox-count" aria-live="polite">
                {t('Image {current} of {total}', { current: index + 1, total })}
              </span>
              <div className="picture-thumbs">
                {files.map((file, at) => (
                  <Press
                    key={at}
                    className="picture-thumb"
                    data-active={at === index || undefined}
                    title={file.name || t('Image')}
                    onPress={() => onChange(at)}
                  >
                    <PictureThumb file={file} />
                  </Press>
                ))}
              </div>
            </div>
            <Round
              className="picture-next"
              kind="floating"
              size="large"
              icon="chevronRight"
              label={t('Next image')}
              onPress={() => onChange(stepIndex(index, 1, total))}
            />
          </>
        )}
      </div>
    </Sheet>
  )
}

/** The place of a picture that is on its way, waits for the user or did not load. */
function Seat({ file: { name, url, state }, onLoad }: { file: Attachment; onLoad(): Promise<unknown> }) {
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState('')
  if (state === 'loading') return <div className="picture-seat"><Spinner size="large" label={t('Loading the picture')} /></div>
  const site = siteOf(url)
  const failed = state === 'failed' || problem !== ''
  async function load() {
    setBusy(true)
    setProblem('')
    await onLoad().catch((error: Error) => setProblem(error.message))
    setBusy(false)
  }
  return (
    <div className="picture-seat">
      <strong>{name}</strong>
      <small title={url} role={failed ? 'alert' : undefined}>
        {problem || t(failed ? 'Could not load the picture from {site}.' : 'Picture from {site}', { site })}
      </small>
      <Button kind="soft" size="tiny" label={failed ? t('Retry') : t('Show the picture')} busy={busy} onPress={() => void load()} />
    </div>
  )
}
