import { useState, type ReactNode } from 'react'
import { fromServer, t } from '../i18n'
import { useAgents } from '../lib/agents'
import { getPassword, saveSettings } from '../lib/api'
import type { Provider, Status } from '../types'
import { Button } from '../ui/Button'
import { Field } from '../ui/Field'
import { Icon } from '../ui/Icon'
import { Row } from '../ui/Row'
import { Sheet } from '../ui/Sheet'
import { Avatar } from './Agents'
import { Update } from './Update'

type Props = {
  /** Name of the open server. */
  name: string
  status: Status | null
  /** Whether the server is responding now. */
  online: boolean
  onStatus(status: Status): void
  /** Opens the welcome screen with accounts. */
  onAccounts(): void
  /** Shows a QR code for another device. */
  onPair(): void
  /** Without an agent: a new one. */
  onAgent(id?: string): void
  /** Instructions and skills of all agents. */
  onShared(): void
  onClose(): void
}

/** Agents, accounts and access: shared by all devices connected to this server. */
export function ServerSettings({ name: server, status, online, onStatus, onAccounts, onPair, onAgent, onShared, onClose }: Props) {
  const agents = useAgents()
  const provider = status?.providers.find(({ id }) => id === status.provider)
  // The version from when the window was opened: a later change on another device will not be silently overwritten.
  const [seen, setSeen] = useState(status?.rev)
  if (seen === undefined && status) setSeen(status.rev)

  return (
    <Sheet title={t('Server settings')} onClose={onClose}>
      <div className="ui-sheet-content">
        <p>{t('{name} · shared by all devices.', { name: server })}</p>
        {!online && <p>{t('No connection to the server. Saved chats are still available.')}</p>}

        {status?.editable && (
          <>
            <ul className="roster" aria-label={t('Agents')}>
              {Object.entries(agents).map(([id, { name, role }]) => {
                const job = status.agents[id]
                if (!job) return null
                return (
                  <li key={id}>
                    <Row
                      label={t('Edit: {name}', { name })}
                      lead={<Avatar agent={id} size={34} />}
                      title={name}
                      note={role}
                      trail={
                        <>
                          {!job.ready && <small>{t('No account')}</small>}
                          <Icon name="chevronRight" size={15} />
                        </>
                      }
                      onPress={() => onAgent(id)}
                    />
                  </li>
                )
              })}
              <li>
                <Row lead={<span className="roster-new"><Icon name="add" size={17} /></span>} title={t('New agent')} onPress={() => onAgent()} />
              </li>
              {status.shared && (
                <li>
                  <Row
                    lead={<span className="roster-new"><Icon name="skill" size={17} /></span>}
                    title={t('For all agents')}
                    note={t('Shared instructions and skills')}
                    trail={<Icon name="chevronRight" size={15} />}
                    onPress={onShared}
                  />
                </li>
              )}
            </ul>
            <p>{t('Replies use up the limits of the chosen accounts. Meld Bot also uses the accounts of the agents it delegates work to.')}</p>
            {status.providers
              .filter(({ login }) => !login)
              .map((item) => (
                <KeyForm
                  key={item.id}
                  provider={item}
                  used={Object.values(status.agents).some((agent) => agent.provider === item.id)}
                  onSave={async (values) => {
                    onStatus(await saveSettings(item.id, values, seen!))
                    onClose()
                  }}
                />
              ))}
          </>
        )}

        {status && !status.editable && provider && <p>{summary(status.ready, provider)}</p>}
        {status?.updates && online && <Update />}
      </div>
      {(status?.editable || status?.protected) && (
        <div className="ui-sheet-actions">
          {/* No other device will find the server at a "localhost" address. */}
          {status?.protected && getPassword() && !['localhost', '127.0.0.1', '[::1]'].includes(location.hostname) && (
            <Button kind="quiet" size="small" icon="qr" label={t('Connect a device')} onPress={onPair} />
          )}
          {status?.editable && status.providers.some(({ login }) => login) && (
            <Button kind="quiet" size="small" label={t('See all accounts')} onPress={onAccounts} />
          )}
        </div>
      )}
    </Sheet>
  )
}

type SaveFormProps = {
  action: string
  children: ReactNode
  /** A form inside the window's content, with the button right below the fields. */
  inline?: boolean
  /** An extra button at the bottom of the window. */
  extra?: ReactNode
  onSave(field: (name: string) => string): Promise<void>
}

export function SaveForm({ action, children, inline, extra, onSave }: SaveFormProps) {
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  async function submit(form: FormData) {
    setSaving(true)
    setError('')
    try {
      await onSave((name) => String(form.get(name) ?? ''))
    } catch (reason) {
      setError((reason as Error).message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <form
      className={inline ? undefined : 'ui-sheet-form'}
      onSubmit={(event) => {
        event.preventDefault()
        void submit(new FormData(event.currentTarget))
      }}
    >
      {inline ? children : <div className="ui-sheet-content">{children}</div>}
      <div className={inline ? 'inline-actions' : 'ui-sheet-actions'}>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <Button submit label={action} busy={saving} />
        {extra}
      </div>
    </form>
  )
}

type KeyFormProps = { provider: Provider; used: boolean; onSave(values: Record<string, string>): Promise<void> }

function KeyForm({ provider, used, onSave }: KeyFormProps) {
  const { label, note, link, fields } = provider
  // A later state change should not fold the form while typing.
  const [open] = useState(used)
  return (
    <details open={open}>
      <summary>
        <Icon name="chevronRight" size={15} /> {t('{name} with an API key', { name: label })}
      </summary>
      <SaveForm inline action={t('Save')} onSave={(field) => onSave(Object.fromEntries(fields.map(({ name }) => [name, field(name)])))}>
        {fields.map(({ name, label, type, required, placeholder, filled, value }) => (
          <Field
            key={name}
            above
            label={fromServer(label)}
            name={name}
            type={type === 'secret' ? 'password' : type}
            autoComplete="off"
            autoCapitalize="off"
            spellCheck={false}
            defaultValue={value}
            placeholder={type === 'secret' && filled ? t('Saved. Enter a new one to change it') : placeholder}
            required={required && !filled}
          />
        ))}
        <p>
          {note && fromServer(note)}{' '}
          {link && (
            <a href={link.url} target="_blank" rel="noreferrer">
              {link.label}
            </a>
          )}
        </p>
      </SaveForm>
    </details>
  )
}

/** A description of the connection when the server holds the settings. */
function summary(ready: boolean, { label, fields }: Provider) {
  if (!ready) {
    const missing = fields.filter(({ required, filled }) => required && !filled).map(({ env }) => env)
    return t('Add {names} to the .env file on the server and restart it.', { names: missing.join(', ') })
  }
  const model = fields.find(({ name }) => name === 'model')?.value
  return t('Connected: {model}. Change the model on the server, in the .env file.', { model: model || label })
}
