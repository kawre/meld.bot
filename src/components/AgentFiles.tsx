import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { LIMITS } from '../../core/files.js'
import { t } from '../i18n'
import { describeFile, newestFirst } from '../lib/agentFiles'
import { type AgentId, useAgent } from '../lib/agents'
import { fetchFile } from '../lib/api'
import { readAttachment } from '../lib/files'
import type { Mirror } from '../lib/mirror'
import type { AgentFile } from '../types'
import { Button } from '../ui/Button'
import { Empty } from '../ui/Empty'
import { Row } from '../ui/Row'
import { Sheet } from '../ui/Sheet'
import { Spinner } from '../ui/Spinner'

/** Longer texts would freeze the window; the whole file can be downloaded. */
const MAX_SHOWN = 200_000

type Props = { agent: AgentId; mirror: Mirror; onProblem(message: string): void }

/** The files an agent keeps between chats. The list follows what the agent does. */
export function AgentFiles({ agent, mirror, onProblem }: Props) {
  const { files: all, status } = useSyncExternalStore(mirror.subscribe, mirror.read, mirror.read)
  const { name } = useAgent(agent)
  const files = all?.[agent]
  const [openId, setOpenId] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [sure, setSure] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const opened = files?.find(({ id }) => id === openId)

  async function run(work: () => Promise<unknown>) {
    setBusy(true)
    try {
      await work()
    } catch (error) {
      onProblem((error as Error).message)
    } finally {
      setBusy(false)
    }
  }
  const add = (chosen: File[]) => run(async () => {
    for (const file of chosen) await mirror.command('file-add', { agent, ...(await encode(file)) })
  })

  if (status?.files === 'off') return <Empty icon="file" text={t('Agents cannot keep files here, because nothing on this server would protect them from other agents.')} />
  if (status?.files === 'sealed') return <Empty icon="file" text={t("Agents' files are locked with a key that cannot be opened now. They open in the Meldbot window on the computer and account where they were saved.")} />
  if (files === null) return <Empty icon="warning" text={t('These files are damaged and cannot be opened.')} />
  if (!files) return <Empty icon="file" text={t('The files will show once connected.')} />

  return (
    <section className="agent-files" aria-label={t('Files')}>
      {files.length === 0 ? <Empty icon="file" text={t('{name} has no files yet', { name })} /> : (
        <ul>
          {newestFirst(files).map((file) => (
            <li key={file.id}>
              <Row icon="file" title={file.name} note={describeFile(file)} onPress={() => setOpenId(file.id)} />
            </li>
          ))}
        </ul>
      )}
      <p>{t('Only you and {name} can read these files. Other agents cannot.', { name })}</p>
      <div className="agent-files-actions">
        <Button kind="soft" size="tiny" icon="add" label={t('Add a file')} busy={busy} onPress={() => input.current?.click()} />
        {files.length > 1 && (
          <Button
            kind="quiet"
            size="tiny"
            danger={sure}
            label={sure ? t('Delete all {count} for good?', { count: files.length }) : t('Delete all')}
            disabled={busy}
            onBlur={() => setSure(false)}
            onPress={() => {
              if (!sure) return setSure(true)
              setSure(false)
              void run(() => mirror.command('file-clear', { agent }))
            }}
          />
        )}
      </div>
      <input
        ref={input}
        type="file"
        multiple
        hidden
        onChange={({ target }) => {
          void add([...(target.files ?? [])])
          target.value = ''
        }}
      />
      {opened && (
        <FileView
          key={opened.id}
          agent={agent}
          file={opened}
          onProblem={onProblem}
          onRemove={() => run(() => mirror.command('file-remove', { agent, id: opened.id }))}
          onClose={() => setOpenId(null)}
        />
      )}
    </section>
  )
}

type ViewProps = { agent: AgentId; file: AgentFile; onProblem(message: string): void; onRemove(): void; onClose(): void }

function FileView({ agent, file, onProblem, onRemove, onClose }: ViewProps) {
  const [content, setContent] = useState<{ text?: string; image?: string; error?: string }>({})
  const [sure, setSure] = useState(false)

  // A new `at` means the agent has saved it again.
  useEffect(() => {
    let left = false
    let address = ''
    async function load() {
      const response = await fetchFile(agent, file.id)
      const next = file.kind === 'text' ? { text: await response.text() } : { image: (address = URL.createObjectURL(await response.blob())) }
      if (left) URL.revokeObjectURL(address)
      else setContent(next)
    }
    load().catch((error: Error) => left || setContent({ error: error.message }))
    return () => {
      left = true
      if (address) URL.revokeObjectURL(address)
    }
  }, [agent, file.id, file.kind, file.at])

  async function download() {
    try {
      // The type is hidden on purpose: the browser must save the file, never open it as a page of the app.
      const data = new Blob([await (await fetchFile(agent, file.id)).arrayBuffer()], { type: 'application/octet-stream' })
      const link = Object.assign(document.createElement('a'), { href: URL.createObjectURL(data), download: file.name })
      link.click()
      setTimeout(() => URL.revokeObjectURL(link.href), 60_000)
    } catch (error) {
      onProblem((error as Error).message)
    }
  }

  const { text, image, error } = content
  return (
    <Sheet title={file.name} onClose={onClose}>
      <div className="ui-sheet-content file-view">
        {!error && !image && text === undefined && <div className="loading"><Spinner label={t('Loading…')} /></div>}
        {error && <p className="error" role="alert">{error}</p>}
        {image && <img src={image} alt={file.name} />}
        {text !== undefined && <pre>{text.slice(0, MAX_SHOWN)}</pre>}
        {text && text.length > MAX_SHOWN && <p>{t('This is only the beginning. Download the file to see all of it.')}</p>}
      </div>
      <div className="ui-sheet-actions">
        <Button label={t('Download')} onPress={() => void download()} />
        <Button kind="quiet" size="small" danger label={sure ? t('Delete for good?') : t('Delete')} onPress={() => (sure ? onRemove() : setSure(true))} />
      </div>
    </Sheet>
  )
}

/** The file as it is; only a photo over the limit is shrunk, because agents read no more anyway. */
async function encode(file: File) {
  if (file.size > LIMITS.file && file.type.startsWith('image/')) {
    const { data } = await readAttachment(file)
    return { name: `${file.name.replace(/\.[^.]*$/, '')}.jpg`, data: data.slice(data.indexOf(',') + 1) }
  }
  // The server says the same, but only after the whole file has been sent.
  if (file.size > LIMITS.file) throw new Error(t('This file is too large (limit 3 MB).'))
  const address = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(new Error(t('Could not read the file "{name}"', { name: file.name })))
    reader.readAsDataURL(file)
  })
  return { name: file.name, data: address.slice(address.indexOf(',') + 1) }
}
