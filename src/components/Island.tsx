import { fromServer, t } from '../i18n'
import { LEAD, useAgent } from '../lib/agents'
import { cachedDetails, problemOf, useDetails } from '../lib/useAccounts'
import { nameOfEffort } from '../lib/useEffort'
import { useIsland } from '../lib/useIsland'
import { jobIn } from '../lib/models'
import type { ChatJob, Status, ThreadLook } from '../types'
import { Button } from '../ui/Button'
import { Spinner } from '../ui/Spinner'
import { DynamicIsland } from '../ui/DynamicIsland'
import { Avatar } from './Agents'
import { ModelIcon } from './ModelIcon'
import { ThreadIcon } from './ThreadIcon'

type Props = { /** Title of the side thread; the main chat goes by the name of the agent. */ title?: string; look?: ThreadLook; status: Status | null; own?: ChatJob; onMain?: () => void; onSettings(): void }

/** Where the user is: with Meld Bot in the main chat or in a thread. It expands on hover into a card with the account and model. */
export function Island({ title, look, status, own: picked, onMain, onSettings }: Props) {
  const state = useIsland()
  const { open, close } = state
  const { name, role } = useAgent(LEAD)
  const { job, own } = jobIn(status, picked)
  const provider = status?.providers.find(({ id }) => id === job?.provider)
  const answer = useDetails(open && status?.editable && provider?.dynamic ? provider.id : null)
  const error = answer instanceof Error ? answer : null
  const details = provider && (error ? undefined : cachedDetails(provider.id))
  const loading = open && status?.editable && provider?.dynamic && !answer && !details
  const models = details?.fields.model
  const model = job?.model || models?.value

  return (
    <DynamicIsland
      state={state}
      className="island"
      anchor="top-center"
      label={title ?? name}
      trigger={<>{look ? <ThreadIcon look={look} size={24} /> : <Avatar size={26} agent={LEAD} glance={open ? 'avatar' : 'off'} />}<span>{title ?? name}</span></>}
      extra={!title && <span className="agent-tag" title={role}>{role}</span>}
    >
      {look?.goal && <p className="island-goal">{look.goal}</p>}
      {look?.local && <p className="island-goal">{t('Kept only in this thread')}</p>}
      {onMain && <Button kind="soft" size="small" icon="back" label={t('Main chat')} onPress={onMain} />}
      <dl>
        <dt>{t('Account')}</dt>
        <dd data-error={Boolean(error)}>
          {error && provider ? problemOf(error, provider) : [provider?.label, fromServer(details?.plan ?? '')].filter(Boolean).join(' · ') || t('No connection')}
          {loading && <Spinner label={t('Checking…')} />}
        </dd>
        <dt>{t('Model')}</dt>
        <dd className="with-icon">
          {provider && <ModelIcon provider={provider.id} model={model} size={15} />}
          {models?.options.find(({ value }) => value === model)?.name ?? (model || t('Default'))}
        </dd>
        {own?.effort && (
          <>
            <dt>{t('Effort')}</dt>
            <dd>{nameOfEffort(own.effort)}</dd>
          </>
        )}
        {job?.think && (
          <>
            <dt>{t('Thinking')}</dt>
            <dd>{t('Always longer')}</dd>
          </>
        )}
      </dl>
      {own && <p className="island-goal">{t('Set only for this chat')}</p>}
      {status?.editable && (
        <Button
          kind="soft"
          size="small"
          icon="settings"
          label={t('Meld Bot settings')}
          onPress={() => {
            close()
            onSettings()
          }}
        />
      )}
    </DynamicIsland>
  )
}
