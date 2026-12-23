import type { Assignment, Status } from '../types'
import type { Account } from './useAccounts'

/** Modele ze wszystkich działających kont i to, co jest teraz wybrane. */
export function modelsOf(status: Status, accounts: Account[], value: Assignment) {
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
  const state = !account || account.details ? 'Wybierz model' : account.error ? 'Konto niedostępne' : 'Sprawdzam…'
  return {
    groups,
    model,
    /** Nazwa wybranego modelu albo powód, dla którego jej nie ma. */
    name: found?.name ?? state,
    provider: status.providers.find(({ id }) => id === value.provider)?.label,
  }
}
