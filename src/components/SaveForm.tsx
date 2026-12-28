import { type ReactNode, useEffect, useState } from 'react'
import { t } from '../i18n'
import { Button } from '../ui/Button'

type Props = {
  action: string
  children: ReactNode
  /** A form inside the window's content, with the button right below the fields. */
  inline?: boolean
  /** Nothing can be saved right now. */
  disabled?: boolean
  /** An extra button at the bottom of the window. */
  extra?: ReactNode
  message?: string
  onSave(field: (name: string) => string): Promise<void>
}

/** A form that saves on the server and says how it went. */
export function SaveForm({ action, children, inline, disabled, extra, message, onSave }: Props) {
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)

  useEffect(() => {
    if (!saved) return
    const timer = setTimeout(() => setSaved(false), 2000)
    return () => clearTimeout(timer)
  }, [saved])

  async function submit(form: FormData) {
    setSaving(true)
    setSaved(false)
    setError('')
    try {
      await onSave((name) => String(form.get(name) ?? ''))
      setSaved(true)
    } catch (reason) {
      setError((reason as Error).message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <form
      className={inline ? 'inline-form' : 'ui-sheet-form'}
      onSubmit={(event) => {
        event.preventDefault()
        void submit(new FormData(event.currentTarget))
      }}
    >
      {inline ? children : <div className="ui-sheet-content">{children}</div>}
      {!inline && (error || message) && <p className="ui-sheet-message error" role="alert">{error || message}</p>}
      <div className={inline ? 'inline-actions' : 'ui-sheet-actions'} aria-live="polite">
        {inline && error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <Button submit label={saved ? t('Saved') : action} busy={saving} disabled={disabled} />
        {extra}
      </div>
    </form>
  )
}
