import { t } from '../../i18n'
import { jobIn, modelsOf } from '../../lib/models'
import type { Account } from '../../lib/useAccounts'
import type { ChatJob, Status } from '../../types'
import { EffortPicker } from '../EffortPicker'
import { ModelPicker } from '../ModelPicker'

type Props = { status: Status; accounts: Account[]; job?: ChatJob; onJob(job: ChatJob | null): void }

export function StepModel({ status, accounts, job: chosen, onJob }: Props) {
  const { job, own } = jobIn(status, chosen)
  if (!job) return null
  const { name, model, provider } = modelsOf(status, accounts, job)
  return (
    <div className="flow-step-model">
      <small>{own ? `${t('Set only for this step')} · ${provider}` : t('Same as Meld Bot')}</small>
      <div>
        <ModelPicker
          status={status}
          accounts={accounts}
          value={{ provider: job.provider, model }}
          onChange={({ provider, model }) => onJob({ provider, model, ...(own?.effort && { effort: own.effort }) })}
          chat={{ name, common: status.agents.meldbot, own: Boolean(own), step: true, onReset: () => onJob(null) }}
        />
        {own && (
          <EffortPicker
            key={own.provider}
            provider={status.providers.find(({ id }) => id === own.provider)}
            status={status}
            think={false}
            onStatus={() => {}}
            own={{ effort: own.effort, step: true, onPick: (effort) => onJob({ ...own, effort }) }}
          />
        )}
      </div>
    </div>
  )
}
