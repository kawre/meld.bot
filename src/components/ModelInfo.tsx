import { useMemo, useState } from 'react'
import { locale, t } from '../i18n'
import { analyzeContext, contextTone, formatTokens } from '../lib/context'
import type { Account } from '../lib/useAccounts'
import type { Assignment, Message, Status } from '../types'
import { Icon } from '../ui/Icon'
import { Press } from '../ui/Press'
import { ContextSheet } from './ContextSheet'
import { EffortPicker } from './EffortPicker'
import { ModelIcon } from './ModelIcon'

type Props = { job?: Assignment; accounts: Account[]; messages?: Message[]; filled?: number; status?: Status | null; think?: boolean; onStatus?(status: Status): void }

export function ModelInfo({ job, accounts, messages, filled, status, think = false, onStatus }: Props) {
  const [open, setOpen] = useState(false)
  const report = useMemo(() => analyzeContext({ messages, job, accounts, status }), [messages, job, accounts, status])

  if (!job?.provider) return null
  const account = accounts.find(({ provider }) => provider.id === job.provider)
  const models = account?.details?.fields.model
  const model = job.model || models?.value || ''
  const name = report.model.name
  const current = report.current
  const loc = locale()
  const number = (value: number) => value.toLocaleString(loc)
  const matching = current && !report.modelMismatch ? current : null
  const tone = matching ? contextTone(matching.percent) : 'normal'

  const summary = matching
    ? matching.estimated
      ? t('Estimated context window: {used} of {limit} tokens', { used: number(matching.used), limit: number(matching.limit) })
      : t('Context after the last reply: {used} tokens; at {limit} it is compacted automatically', { used: number(matching.used), limit: number(matching.limit) })
    : report.modelMismatch && current
      ? t('Last data is from {from}; current model is {to}', { from: report.modelMismatch.name, to: name })
      : t('No context window data for this model in this chat')

  const hint = `${summary} · ${t('Click to view context growth and breakdown')}`

  return (
    <>
      <div className="model-info">
        <ModelIcon provider={job.provider} model={model} size={13} />
        <span title={name}>{name}</span>
        {status && onStatus && (
          <EffortPicker key={job.provider} provider={status.providers.find(({ id }) => id === job.provider)} status={status} think={think || Boolean(job.think)} onStatus={onStatus} />
        )}
        <Press
          className="context-info"
          data-tone={tone}
          title={hint}
          label={summary}
          aria-haspopup="dialog"
          aria-expanded={open}
          onPress={() => setOpen(true)}
        >
          <Icon name="context" size={12} />
          {t('Context')}
          <div
            className="context-meter"
            role={matching ? 'meter' : undefined}
            aria-label={matching ? t('Context window usage') : undefined}
            aria-valuemin={matching ? 0 : undefined}
            aria-valuemax={matching?.limit}
            aria-valuenow={matching ? Math.min(matching.used, matching.limit) : undefined}
            aria-hidden={matching ? undefined : true}
          >
            {matching && <i style={{ width: `${Math.min(100, (100 * matching.used) / matching.limit)}%` }} />}
          </div>
          {matching && (
            <strong className="context-info-value">
              {matching.estimated ? `~${matching.percent}%` : `${matching.percent}%`}
            </strong>
          )}
          {!matching && current && (
            <strong className="context-info-value">
              {formatTokens(current.used, loc)}
            </strong>
          )}
        </Press>
        {filled !== undefined && (
          <Press
            className="context-info summary-info"
            title={`${t('To the chat summary: {percent}%', { percent: filled })} · ${t('At 100% Meld Bot sums up the older messages and keeps the latest ones word for word.')}`}
            label={t('To the chat summary: {percent}%', { percent: filled })}
            aria-haspopup="dialog"
            aria-expanded={open}
            onPress={() => setOpen(true)}
          >
            <span className="summary-info-name">{t('To the chat summary:')}</span>
            <span className="summary-info-short">{t('Summary')}</span>
            <strong className="context-info-value">{filled}%</strong>
          </Press>
        )}
      </div>
      {open && <ContextSheet report={report} filled={filled} onClose={() => setOpen(false)} />}
    </>
  )
}
