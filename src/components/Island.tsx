import { type AgentId, useAgent } from '../lib/agents'
import { cachedDetails, problemOf, useDetails } from '../lib/useAccounts'
import { useIsland } from '../lib/useIsland'
import type { Status } from '../types'
import { Button } from '../ui/Button'
import { DynamicIsland } from '../ui/DynamicIsland'
import { Avatar } from './Agents'
import { ModelIcon } from './ModelIcon'

type Props = { agent: AgentId; status: Status | null; onSettings(): void }

/** Nazwa agenta, która po najechaniu rozwija się w kartę z jego kontem i modelem. */
export function Island({ agent, status, onSettings }: Props) {
  const state = useIsland()
  const { open, close } = state
  const { name, role } = useAgent(agent)
  const job = status?.agents[agent]
  const provider = status?.providers.find(({ id }) => id === job?.provider)
  const answer = useDetails(open && status?.editable && provider?.dynamic ? provider.id : null)
  const error = answer instanceof Error ? answer : null
  const details = provider && (error ? undefined : cachedDetails(provider.id))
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
        <dt>Konto</dt>
        <dd data-error={Boolean(error)}>
          {error && provider ? problemOf(error, provider) : [provider?.label, details?.plan].filter(Boolean).join(' · ') || 'Brak połączenia'}
        </dd>
        <dt>Model</dt>
        <dd className="with-icon">
          {provider && <ModelIcon provider={provider.id} model={model} size={15} />}
          {models?.options.find(({ value }) => value === model)?.name ?? (model || 'Domyślny')}
        </dd>
        {job?.think && (
          <>
            <dt>Myślenie</dt>
            <dd>Zawsze dłuższe</dd>
          </>
        )}
      </dl>
      {status?.editable && (
        <Button
          kind="soft"
          size="small"
          icon="settings"
          label="Ustawienia agenta"
          onPress={() => {
            close()
            onSettings()
          }}
        />
      )}
    </DynamicIsland>
  )
}
