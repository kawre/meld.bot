import { useEffect, useState } from 'react'
import { type AgentId, useAgent } from '../lib/agents'
import { cachedDetails, problemOf, useDetails } from '../lib/useAccounts'
import { useIsland } from '../lib/useIsland'
import type { Status } from '../types'
import { Button } from '../ui/Button'
import { Press } from '../ui/Press'
import { Avatar } from './Agents'
import { ModelIcon } from './ModelIcon'

type Props = { agent: AgentId; status: Status | null; onSettings(): void }

/** Nazwa agenta, która po najechaniu rozwija się w kartę z jego kontem i modelem. */
export function Island({ agent, status, onSettings }: Props) {
  const { open, root, close, area, head } = useIsland()
  const [expanded, setExpanded] = useState(false)
  const { name, role } = useAgent(agent)
  const job = status?.agents[agent]
  const provider = status?.providers.find(({ id }) => id === job?.provider)
  const answer = useDetails(open && status?.editable && provider?.dynamic ? provider.id : null)
  const error = answer instanceof Error ? answer : null
  const details = provider && (error ? undefined : cachedDetails(provider.id))
  const models = details?.fields.model
  const model = job?.model || models?.value

  // Rozsuwająca się karta przesuwa awatar pod kursorem. Reagujemy dopiero na nowe najechanie.
  useEffect(() => {
    if (!open) {
      setExpanded(false)
      return
    }
    let cancelled = false
    const transitions = root.current!.getAnimations()
    Promise.allSettled(transitions.map((animation) => animation.finished)).then(() => {
      if (!cancelled) setExpanded(true)
    })
    return () => { cancelled = true }
  }, [open])

  return (
    <div className="island" {...area}>
      <Press className="island-head" aria-controls="island-card" {...head}>
        <Avatar size={26} agent={agent} glance={open && expanded ? 'avatar' : 'off'} />
        <span>
          {name}
          <small>{role}</small>
        </span>
      </Press>
      <div className="island-card" id="island-card" inert={!open}>
        <div>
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
        </div>
      </div>
    </div>
  )
}
