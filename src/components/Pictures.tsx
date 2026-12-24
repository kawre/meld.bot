import { useState, type ComponentProps } from 'react'
import { t } from '../i18n'
import { siteOf } from '../lib/pictures'
import type { Attachment } from '../types'
import { Button } from '../ui/Button'
import { Press } from '../ui/Press'
import { Sheet } from '../ui/Sheet'
import { Spinner } from '../ui/Spinner'

type Props = Omit<ComponentProps<'div'>, 'onLoad'> & {
  files: Attachment[]
  /** Asks the server for the picture at this position. */
  onLoad(index: number): Promise<unknown>
}

/** Pictures an agent shows. They come from the server together with the message, never from the web. */
export function Pictures({ files, onLoad, children, ...rest }: Props) {
  return (
    <div className="pictures" {...rest} data-many={files.length > 1}>
      {files.map((file, index) => (file.data ? <Picture key={index} file={file} /> : <Seat key={index} file={file} onLoad={() => onLoad(index)} />))}
      {children}
    </div>
  )
}

function Picture({ file: { name, data, width, height } }: { file: Attachment }) {
  const [large, setLarge] = useState(false)
  return (
    <>
      <Press className="picture" title={t('Enlarge the view')} onPress={() => setLarge(true)}>
        <img src={data} alt={name} width={width} height={height} />
      </Press>
      {large && (
        <Sheet wide title={name} onClose={() => setLarge(false)}>
          <div className="picture-large"><img src={data} alt={name} /></div>
        </Sheet>
      )}
    </>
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
