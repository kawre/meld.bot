import { useState } from 'react'
import { LIMITS } from '../../core/tokens.js'
import { t } from '../i18n'
import { enterToken } from '../lib/api'
import { Button } from '../ui/Button'
import { Field } from '../ui/Field'

type Props = { id: string; password?: boolean; onCancel(): void }

export function EnterToken({ id, password, onCancel }: Props) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function save(form: FormData) {
    setBusy(true)
    setError('')
    try {
      await enterToken(id, String(form.get('value') ?? ''))
    } catch (reason) {
      setError((reason as Error).message)
      setBusy(false)
    }
  }

  return (
    <form
      className="enter-token"
      onSubmit={(event) => {
        event.preventDefault()
        if (!busy) void save(new FormData(event.currentTarget))
      }}
    >
      <Field type="password" label={t(password ? 'Password' : 'Token')} placeholder={t(password ? 'Enter the password here' : 'Paste the token here')} name="value" required maxLength={password ? LIMITS.password : LIMITS.value} readOnly={busy} autoComplete="new-password" autoCapitalize="none" spellCheck={false} />
      {error && <p className="error" role="alert">{error}</p>}
      <div className="consent-actions">
        <Button kind="soft" size="small" label={t('Cancel')} disabled={busy} onPress={onCancel} />
        <Button submit size="small" label={t('Save in the vault')} busy={busy} />
      </div>
    </form>
  )
}
