import { fromServer, t } from '../i18n'
import { type AgentId, useAgent } from '../lib/agents'
import { cachedDetails, problemOf, useDetails } from '../lib/useAccounts'
import { useIsland } from '../lib/useIsland'
import type { Status } from '../types'
import { Button } from '../ui/Button'
import { Spinner } from '../ui/Spinner'
import { DynamicIsland } from '../ui/DynamicIsland'
import { Avatar } from './Agents'
import { ModelIcon } from './ModelIcon'

type Props = { agent: AgentId; status: Status | null; onSettings(): void }

/** The agent's name, which expands on hover into a card with its account and model. */
export function Island({ agent, status, onSettings }: Props) {
  const state = useIsland()
  const { open, close } = state
  const { name, role } = useAgent(agent)
  const job = status?.agents[agent]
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
      label={name}
      trigger={<><Avatar size={26} agent={agent} glance={open ? 'avatar' : 'off'} /><span>{name}</span></>}
      extra={role && <span className="agent-tag" title={role}>{role}</span>}
    >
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
        {job?.think && (
          <>
            <dt>{t('Thinking')}</dt>
            <dd>{t('Always longer')}</dd>
          </>
        )}
      </dl>
      {status?.editable && (
        <Button
          kind="soft"
          size="small"
          icon="settings"
          label={t('Agent settings')}
          onPress={() => {
            close()
            onSettings()
          }}
        />
      )}
    </DynamicIsland>
  )
}
