import { locale, t } from '../i18n'
import type { Account } from '../lib/useAccounts'
import type { Assignment, Message } from '../types'
import { Icon } from '../ui/Icon'
import { ModelIcon } from './ModelIcon'

type Props = { job?: Assignment; accounts: Account[]; messages?: Message[] }

export function ModelInfo({ job, accounts, messages }: Props) {
  if (!job?.provider) return null
  const account = accounts.find(({ provider }) => provider.id === job.provider)
  const models = account?.details?.fields.model
  const model = job.model || models?.value || ''
  const name = models?.options.find(({ value }) => value === model)?.name || model || account?.provider.label || job.provider
  const last = messages?.findLast((message) => message.role === 'assistant' && !message.error && !message.step && !message.team && !message.deeds)
  const context = last?.context
  const usage = context?.provider === job.provider && context.model === job.model ? context : null
  const hint = usage
    ? t('Context window after the last reply: {used} of {limit} tokens', { used: usage.used.toLocaleString(locale()), limit: usage.limit.toLocaleString(locale()) })
    : t('No context window data for this model in this chat')

  return (
    <div className="model-info">
      <ModelIcon provider={job.provider} model={model} size={13} />
      <span title={name}>{name}</span>
      <div
        className="context-info"
        title={hint}
        role={usage ? 'meter' : 'img'}
        aria-label={usage ? t('Context window usage') : hint}
        aria-valuemin={usage ? 0 : undefined}
        aria-valuemax={usage?.limit}
        aria-valuenow={usage ? Math.min(usage.used, usage.limit) : undefined}
        aria-valuetext={usage ? hint : undefined}
      >
        <Icon name="context" size={12} />
        {t('Context')}
        <div className="context-meter">
          {usage && <i style={{ width: `${Math.min(100, 100 * usage.used / usage.limit)}%` }} />}
        </div>
      </div>
    </div>
  )
}
