import { useState } from 'react'
import { t } from '../i18n'
import { getPdf } from '../lib/api'
import { aboutPdf, isUnread } from '../lib/pdf'
import type { Attachment } from '../types'
import { Icon } from '../ui/Icon'
import { Press } from '../ui/Press'
import { Spinner } from '../ui/Spinner'

/** Long enough to save the file from the browser's viewer. */
const KEEP = 10 * 60_000

/** The browser shows the file in a new tab, in its own closed viewer. Where there is none, it is saved. */
async function open({ name, data }: Attachment) {
  const url = URL.createObjectURL(new Blob([await getPdf(data)], { type: 'application/pdf' }))
  setTimeout(() => URL.revokeObjectURL(url), KEEP)
  if (!matchMedia('(pointer: coarse)').matches && window.open(url)) return
  const link = document.createElement('a')
  link.href = url
  link.download = /\.pdf$/i.test(name) ? name : `${name}.pdf`
  link.click()
}

/** A PDF in a message or in the message field; a click opens the original. */
export function PdfCard({ file }: { file: Attachment }) {
  const [opening, setOpening] = useState(false)
  const [problem, setProblem] = useState('')
  const reading = isUnread(file)
  function show() {
    setOpening(true)
    setProblem('')
    open(file).catch((error: Error) => setProblem(error.message)).finally(() => setOpening(false))
  }
  return (
    <Press className="pdf-card" title={file.name} disabled={reading || opening} onPress={show}>
      {reading || opening ? <Spinner /> : <Icon name="file" />}
      <b>{file.name}</b>
      <small role={problem ? 'alert' : undefined}>{problem || (reading ? t('Reading…') : aboutPdf(file))}</small>
    </Press>
  )
}
