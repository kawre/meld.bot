import { t } from '../i18n/index.ts'
import { LEAD } from '../../core/former.js'
import type { Assignment, ChatJob, Status } from '../types'
import type { Account } from './useAccounts'

export function jobIn(status: Status | null | undefined, own?: ChatJob) {
  const common = status?.agents[LEAD]
  const provider = common && own && status.providers.find(({ id }) => id === own.provider)
  if (!provider) return { job: common }
  const ready = provider.fields.every(({ required, filled }) => !required || filled)
  return { job: { ...common, provider: own.provider, model: own.model, think: !own.effort && common.think, ready }, own }
}

/** Models from all working accounts and what is selected now. */
export function modelsOf(status: Status, accounts: Account[], value: Assignment) {
  const groups = status.providers.flatMap((provider) => {
    const account = accounts.find((item) => item.provider.id === provider.id)
    if (account) return account.details ? [{ provider, models: account.details.fields.model?.options ?? [] }] : []
    // A key provider: a single model from the form, available once a key is entered.
    const model = provider.fields.find(({ name }) => name === 'model')?.value ?? ''
    const ready = provider.fields.every(({ required, filled }) => !required || filled)
    return ready ? [{ provider, models: [{ value: model, name: model }] }] : []
  })
  const account = accounts.find(({ provider }) => provider.id === value.provider)
  const model = value.model || account?.details?.fields.model?.value || ''
  const found = groups.find(({ provider }) => provider.id === value.provider)?.models.find((item) => item.value === model)
  const state = !account || account.details ? t('Pick a model') : account.error ? t('Account unavailable') : t('Checking…')
  return {
    groups,
    model,
    /** Name of the selected model, or the reason there is none. */
    name: found?.name ?? state,
    provider: status.providers.find(({ id }) => id === value.provider)?.label,
  }
}
