import { useLayoutEffect, useRef, useState } from 'react'
import { t } from '../i18n'
import { modelsOf } from '../lib/models'
import type { Account } from '../lib/useAccounts'
import type { Assignment, Status } from '../types'
import { Icon } from '../ui/Icon'
import { Row } from '../ui/Row'
import { Spinner } from '../ui/Spinner'
import { ModelIcon } from './ModelIcon'

type Props = {
  status: Status
  accounts: Account[]
  value: Assignment
  onChange(value: Assignment): void
}

/** Models from all working accounts in one list. */
export function ModelPicker({ status, accounts, value, onChange }: Props) {
  const [open, setOpen] = useState(false)
  const list = useRef<HTMLDivElement>(null)
  // An open list starts at the selected model.
  useLayoutEffect(() => {
    const chosen = list.current?.querySelector<HTMLElement>('[aria-pressed="true"]')
    if (open && chosen) list.current!.scrollTop = chosen.offsetTop - 84
  }, [open])
  const { groups, model, name, provider } = modelsOf(status, accounts, value)
  const loading = accounts.some(({ details, error }) => !details && !error)

  return (
    <div className="picker">
      <Row
        className="picker-current"
        label={`Model: ${name}`}
        aria-expanded={open}
        lead={<ModelIcon provider={value.provider} model={model} size={20} />}
        title={name}
        note={provider}
        trail={<Icon name="chevronDown" />}
        onPress={() => setOpen(!open)}
      />
      {open && (
        <div className="picker-list" ref={list}>
          {groups.map(({ provider, models }) => (
            <div key={provider.id} role="group" aria-label={provider.label}>
              <small>{provider.label}</small>
              {models.map((item) => {
                const chosen = provider.id === value.provider && item.value === model
                return (
                  <Row
                    key={item.value}
                    size="small"
                    pressed={chosen}
                    selected={chosen}
                    lead={<ModelIcon provider={provider.id} model={item.value} size={17} />}
                    title={item.name}
                    trail={chosen && <Icon name="check" size={15} />}
                    onPress={() => {
                      onChange({ provider: provider.id, model: item.value })
                      setOpen(false)
                    }}
                  />
                )
              })}
            </div>
          ))}
          {loading && <div className="loading"><Spinner label={t('Checking…')} /></div>}
          {groups.length === 0 && !loading && <p>{t('Connect an account in the server settings first.')}</p>}
        </div>
      )}
    </div>
  )
}
