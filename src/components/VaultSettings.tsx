import { useState } from 'react'
import { HEADER, isPassword, LIMITS } from '../../core/tokens.js'
import { t } from '../i18n'
import { agentOf, LEAD, useAgents } from '../lib/agents'
import { removeToken } from '../lib/api'
import { describeTokenUse, mayUse, type Used } from '../lib/uses'
import { sendToken, useVault, vaultText } from '../lib/useVault'
import type { Token, Tokens } from '../types'
import { Button } from '../ui/Button'
import { Field } from '../ui/Field'
import { Icon } from '../ui/Icon'
import { Row } from '../ui/Row'
import { Sheet } from '../ui/Sheet'
import { Spinner } from '../ui/Spinner'
import { Switch } from '../ui/Switch'
import { SaveForm } from './SaveForm'

type Props = { place: 'apart' | 'here' | 'off'; online: boolean }

/** The page of the server settings with private tokens: who may use which, and who did. */
export function VaultSettings({ place, online }: Props) {
  const agents = useAgents()
  const { vault, setVault, error, loading, reset } = useVault({ place, online })
  /** The token being edited; an empty one is new. */
  const [draft, setDraft] = useState<Partial<Token> | null>(null)

  return (
    <div className="ui-sheet-content">
      <p>
        {t(vaultText[place])}
      </p>
      {!online && <p>{t('No connection to the server. Changes cannot be saved now.')}</p>}
      {error && <p className="error" role="alert">{error}</p>}
      {loading && <div className="loading"><Spinner label={t('Loading…')} /></div>}
      {vault?.state === 'sealed' && (
        <>
          <p>{t('The saved tokens cannot be opened, because their key is missing or has changed.')}</p>
          <div><Button kind="soft" size="small" danger disabled={!online} label={t('Delete them and start over')} onPress={() => void reset()} /></div>
        </>
      )}
      {vault?.state === 'on' && (
        <>
          <div className="skills">
            <ul>
              {vault.tokens.map((token) => (
                <li key={token.id}>
                  <Row
                    icon="token"
                    label={t('Edit: {name}', { name: token.name })}
                    title={token.name}
                    note={[isPassword(token) ? t('Opens locked files') : token.hosts.join(', '), mayUse(token.agents)].filter(Boolean).join(' · ')}
                    trail={<Icon name="chevronRight" size={15} />}
                    onPress={() => setDraft(token)}
                  />
                </li>
              ))}
            </ul>
            {vault.tokens.length < LIMITS.tokens && (
              <div className="skill-actions">
                <Button kind="soft" size="tiny" icon="add" disabled={!online} label={t('New token')} onPress={() => setDraft({})} />
                <Button kind="soft" size="tiny" icon="add" disabled={!online} label={t('New password')} onPress={() => setDraft({ kind: 'password' })} />
              </div>
            )}
          </div>
          {vault.log.length > 0 && (
            <div className="ui-field">
              {t('Recent use')}
              <ul className="token-log">
                {vault.log.map((use, index) => <Use key={`${use.at}-${index}`} {...describeTokenUse(use, (id) => agentOf(agents, id).name)} />)}
              </ul>
            </div>
          )}
        </>
      )}
      {draft && vault && <TokenEditor token={draft} rev={vault.rev} onChange={setVault} onClose={() => setDraft(null)} />}
    </div>
  )
}

function Use({ title, end, note }: Used) {
  return (
    <li>
      <span>{title}{end && <span className="error"> · {end}</span>}</span>
      <small>{note}</small>
    </li>
  )
}

type EditorProps = { token: Partial<Token>; rev: number; onChange(vault: Tokens): void; onClose(): void }

function TokenEditor({ token, rev, onChange, onClose }: EditorProps) {
  const password = isPassword(token)
  const [allowed, setAllowed] = useState(!token.id || (token.agents ?? []).includes(LEAD))
  const [reveal, setReveal] = useState(token.reveal ?? false)
  const [sure, setSure] = useState(false)
  const [error, setError] = useState('')

  async function remove(id: string) {
    if (!sure) return setSure(true)
    try {
      onChange(await removeToken(id, rev))
      onClose()
    } catch (reason) {
      setError((reason as Error).message)
    }
  }

  return (
    <Sheet title={token.name ?? t(password ? 'New password' : 'New token')} onClose={onClose}>
      <SaveForm
        action={token.id ? t('Save') : t('Add')}
        onSave={async (field) => {
          const [name, about, header, hosts, value] = ['name', 'about', 'header', 'hosts', 'value'].map(field)
          onChange(await sendToken({ id: token.id, ...(password && { kind: 'password' }), name, about, header, hosts, value, reveal, agents: allowed ? [LEAD] : [] }, rev))
          onClose()
        }}
        message={error || (sure ? t('Are you sure? It cannot be undone') : '')}
        extra={token.id && (
          <Button kind="quiet" size="small" danger label={sure ? t('Confirm') : t(password ? 'Delete password' : 'Delete token')} onPress={() => void remove(token.id!)} />
        )}
      >
        <Field above label={t(password ? 'Password name' : 'Token name')} name="name" defaultValue={token.name} maxLength={LIMITS.name} required autoComplete="off" placeholder={t(password ? 'E.g. Bank statements' : 'E.g. GitHub')} />
        <Field above label={t('What it is for')} name="about" defaultValue={token.about} maxLength={LIMITS.about} autoComplete="off" placeholder={t(password ? 'E.g. PDF files my bank sends by e-mail' : 'E.g. Issues in my repositories')} />
        <Field
          above
          type="password"
          label={t(password ? 'Password' : 'Token')}
          name="value"
          maxLength={password ? LIMITS.password : LIMITS.value}
          required={!token.id}
          autoComplete="new-password"
          placeholder={token.id ? t(password ? 'Saved. Enter a new one to change it' : 'Saved. Paste a new one to replace it') : undefined}
        />
        {!password && <Field above label={t('Addresses it may be sent to')} name="hosts" defaultValue={token.hosts?.join(', ')} required autoComplete="off" autoCapitalize="none" spellCheck={false} placeholder="api.github.com" />}
        <Switch label={t('Meld Bot may use it')} note={t('In the main chat, in threads and in workflows.')} checked={allowed} onChange={({ target }) => setAllowed(target.checked)} />
        {!password && <Field above label={t('Header it is sent in')} name="header" defaultValue={token.header ?? HEADER} autoComplete="off" autoCapitalize="none" spellCheck={false} />}
        {!password && <Switch
          label={t('Meld Bot may read its text')}
          note={t('Only for command-line programs. The text then goes to the model and can leak through anything the agent runs, because it works on that computer.')}
          checked={reveal}
          onChange={({ target }) => setReveal(target.checked)}
        />}
      </SaveForm>
    </Sheet>
  )
}
