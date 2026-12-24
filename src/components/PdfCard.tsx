import { useState } from 'react'
import { t } from '../i18n'
import { getPdf } from '../lib/api'
import { aboutPdf, isLocked, isUnread, type Locked } from '../lib/pdf'
import type { Attachment } from '../types'
import { Button } from '../ui/Button'
import { Field } from '../ui/Field'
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
  return isLocked(file) ? <LockedCard file={file} /> : <Card file={file} />
}

function Card({ file }: { file: Attachment }) {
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

/** The password is only here until it is used, and the card then goes back to reading. */
function LockedCard({ file: { name, problem, unlock } }: { file: Locked }) {
  const [password, setPassword] = useState('')
  return (
    <div className="pdf-lock" title={name}>
      <Icon name="file" />
      <b>{name}</b>
      <small role={problem ? 'alert' : undefined}>{problem ?? t('This PDF needs a password')}</small>
      <div>
        <Field
          type="password"
          size="small"
          label={t('Password for {name}', { name })}
          placeholder={t('Password')}
          autoComplete="off"
          // The user was just typing here.
          autoFocus={problem !== undefined}
          value={password}
          onChange={({ target }) => setPassword(target.value)}
          onKeyDown={(event) => {
            if (event.key !== 'Enter' || event.nativeEvent.isComposing) return
            // The message field is a form around this one.
            event.preventDefault()
            if (password) unlock(password)
          }}
        />
        <Button size="tiny" label={t('Unlock')} disabled={!password} onPress={() => unlock(password)} />
      </div>
    </div>
  )
}
