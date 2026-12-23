import { Check, ChevronDown } from 'lucide-react'
import { useLayoutEffect, useRef, useState } from 'react'
import type { Account } from '../lib/useAccounts'
import type { Assignment, Status } from '../types'
import { ModelIcon } from './ModelIcon'

type Props = {
  status: Status
  accounts: Account[]
  value: Assignment
  onChange(value: Assignment): void
}

/** Modele ze wszystkich działających kont na jednej liście. */
export function ModelPicker({ status, accounts, value, onChange }: Props) {
  const [open, setOpen] = useState(false)
  const list = useRef<HTMLDivElement>(null)
  // Otwarta lista zaczyna od wybranego modelu.
  useLayoutEffect(() => {
    const chosen = list.current?.querySelector<HTMLElement>('[aria-pressed="true"]')
    if (open && chosen) list.current!.scrollTop = chosen.offsetTop - 84
  }, [open])
  const groups = status.providers.flatMap((provider) => {
    const account = accounts.find((item) => item.provider.id === provider.id)
    if (account) return account.details ? [{ provider, models: account.details.fields.model?.options ?? [] }] : []
    // Dostawca na klucz: jeden model z formularza, dostępny po wpisaniu klucza.
    const model = provider.fields.find(({ name }) => name === 'model')?.value ?? ''
    const ready = provider.fields.every(({ required, filled }) => !required || filled)
    return ready ? [{ provider, models: [{ value: model, name: model }] }] : []
  })
  const account = accounts.find(({ provider }) => provider.id === value.provider)
  const model = value.model || account?.details?.fields.model?.value || ''
  const found = groups.find(({ provider }) => provider.id === value.provider)?.models.find((item) => item.value === model)
  const label = status.providers.find(({ id }) => id === value.provider)?.label
  const state = !account || account.details ? 'Wybierz model' : account.error ? 'Konto niedostępne' : 'Sprawdzam…'

  return (
    <div className="picker">
      <button
        type="button"
        className="picker-current"
        aria-label={`Model: ${found?.name ?? state}`}
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        <ModelIcon provider={value.provider} model={model} size={20} />
        <span>
          {found?.name ?? state}
          <small>{label}</small>
        </span>
        <ChevronDown size={16} />
      </button>
      {open && (
        <div className="picker-list" ref={list}>
          {groups.map(({ provider, models }) => (
            <div key={provider.id} role="group" aria-label={provider.label}>
              <small>{provider.label}</small>
              {models.map((item) => {
                const chosen = provider.id === value.provider && item.value === model
                return (
                  <button
                    type="button"
                    key={item.value}
                    aria-pressed={chosen}
                    onClick={() => {
                      onChange({ provider: provider.id, model: item.value })
                      setOpen(false)
                    }}
                  >
                    <ModelIcon provider={provider.id} model={item.value} size={17} />
                    <span>{item.name}</span>
                    {chosen && <Check size={15} />}
                  </button>
                )
              })}
            </div>
          ))}
          {groups.length === 0 && <p>Najpierw podłącz konto w ustawieniach serwera.</p>}
        </div>
      )}
    </div>
  )
}
