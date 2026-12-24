import { Fragment, useState } from 'react'
import { fromServer, t } from '../i18n'
import { saveSettings } from '../lib/api'
import type { Account } from '../lib/useAccounts'
import type { Provider, Status } from '../types'
import { Field } from '../ui/Field'
import { Icon } from '../ui/Icon'
import { AccountRow } from './Accounts'
import { SaveForm } from './SaveForm'

type Props = {
  status: Status
  accounts: Account[]
  check(id: string): void
  online: boolean
  onStatus(status: Status): void
}

/** The page of the server settings with subscriptions and API keys. */
export function AccountsSettings({ status, accounts, check, online, onStatus }: Props) {
  // The version from when the window was opened: a later change on another device will not be silently overwritten.
  const [seen, setSeen] = useState(status.rev)
  const keyed = status.providers.filter(({ login }) => !login)

  return (
    <div className="ui-sheet-content">
      {!online && <p>{t('No connection to the server. Changes cannot be saved now.')}</p>}
      <p>{t('Replies use up the limits of the chosen accounts. Meld Bot also uses the accounts of the agents it delegates work to.')}</p>
      {accounts.length > 0 && (
        <ul className="accounts" aria-label={t('Subscriptions')}>
          {accounts.map((account) => (
            <AccountRow key={account.provider.id} {...account} onCheck={() => check(account.provider.id)} />
          ))}
        </ul>
      )}
      {keyed.map((provider) => (
        <KeyForm
          key={provider.id}
          provider={provider}
          used={[...Object.values(status.agents), ...(status.editor ? [status.editor] : [])].some((agent) => agent.provider === provider.id)}
          online={online}
          onSave={async (values) => {
            const next = await saveSettings(provider.id, values, seen)
            setSeen(next.rev)
            onStatus(next)
          }}
        />
      ))}
    </div>
  )
}

type KeyFormProps = { provider: Provider; used: boolean; online: boolean; onSave(values: Record<string, string>): Promise<void> }

function KeyForm({ provider, used, online, onSave }: KeyFormProps) {
  const { label, note, link, fields } = provider
  // A later state change should not fold the form while typing.
  const [open] = useState(used)
  // Fresh fields after saving, so that a key does not stay typed in.
  const [round, setRound] = useState(0)
  return (
    <details open={open}>
      <summary>
        <Icon name="chevronRight" size={15} /> {t('{name} with an API key', { name: label })}
      </summary>
      <SaveForm
        inline
        action={t('Save')}
        disabled={!online}
        onSave={async (field) => {
          await onSave(Object.fromEntries(fields.map(({ name }) => [name, field(name)])))
          setRound(round + 1)
        }}
      >
        <Fragment key={round}>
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
        </Fragment>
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
