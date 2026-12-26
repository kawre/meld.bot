import { locale, t } from '../i18n'
import type { Account } from '../lib/useAccounts'
import type { Assignment, Message, Status } from '../types'
import { Icon } from '../ui/Icon'
import { EffortPicker } from './EffortPicker'
import { ModelIcon } from './ModelIcon'

type Props = { job?: Assignment; accounts: Account[]; messages?: Message[]; status?: Status | null; think?: boolean; onStatus?(status: Status): void }

function withVersion(name: string, exact = '') {
  const [, major, minor] = /^claude-[a-z]+-(\d+)(?:-(\d{1,2})(?!\d))?/.exec(exact) ?? []
  return major && !/\d/.test(name) ? `${name} ${minor ? `${major}.${minor}` : major}` : name
}

export function ModelInfo({ job, accounts, messages, status, think = false, onStatus }: Props) {
  if (!job?.provider) return null
  const account = accounts.find(({ provider }) => provider.id === job.provider)
  const models = account?.details?.fields.model
  const model = job.model || models?.value || ''
  const label = models?.options.find(({ value }) => value === model)?.name || model || account?.provider.label || job.provider
  const last = messages?.findLast((message) => message.role === 'assistant' && !message.error && !message.step && !message.team && !message.deeds)
  const context = last?.context
  const usage = context?.provider === job.provider && context.model === job.model ? context : null
  const name = withVersion(label, usage?.exact)
  const number = (value: number) => value.toLocaleString(locale())
  const spent = last?.spent
  const window = usage
    ? t('Context window after the last reply: {used} of {limit} tokens', { used: number(usage.used), limit: number(usage.limit) })
    : t('No context window data for this model in this chat')
  const hint = spent
    ? `${window}\n${t('The last reply used in all: {input} new tokens, {reused} read again from the cache and {output} written; calls of the model: {calls}', { input: number(spent.input + spent.saved), reused: number(spent.reused), output: number(spent.output), calls: number(spent.calls) })}`
    : window

  return (
    <div className="model-info">
      <ModelIcon provider={job.provider} model={model} size={13} />
      <span title={name}>{name}</span>
      {status && onStatus && (
        <EffortPicker key={job.provider} provider={status.providers.find(({ id }) => id === job.provider)} status={status} think={think || Boolean(job.think)} onStatus={onStatus} />
      )}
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
