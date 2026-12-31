import { useState } from 'react'
import { LIMITS } from '../../core/dictation.js'
import { t } from '../i18n'
import type { DictationModels } from '../lib/useDictationModels'
import { Button } from '../ui/Button'
import { Field } from '../ui/Field'
import { Select } from '../ui/Select'

const OTHER = '\n'

type Props = { found: DictationModels; value: string; onChange(value: string): void }

export function DictationModel({ found, value, onChange }: Props) {
  const { models, error, loading, empty, retry } = found
  const [typing, setTyping] = useState(false)
  const unlisted = value !== '' && !models.some(({ id }) => id === value)

  if (loading || (models.length > 0 && !typing)) {
    return (
      <div className="dictation-model" aria-busy={loading}>
        <Select
          label={t('Model')}
          value={value}
          disabled={loading}
          options={[
            { value: '', label: t('Chosen by the service') },
            ...(unlisted ? [{ value, label: value }] : []),
            ...models.map(({ id, live }) => ({ value: id, label: live ? t('{name} · live text', { name: id }) : id })),
            { value: OTHER, label: t('Another model…') },
          ]}
          onChange={(next) => (next === OTHER ? setTyping(true) : onChange(next))}
        />
        {loading && <p role="status">{t('Checking the models of this service…')}</p>}
        {models.some(({ id, live }) => live && id === value) && <p>{t('With this model the words appear in the message field while you speak.')}</p>}
        {!loading && unlisted && <p>{t('This service does not list {name}, so dictation may not work with it.', { name: value })}</p>}
      </div>
    )
  }
  return (
    <div className="dictation-model">
      <Field above label={t('Model (if needed)')} value={value} onChange={(event) => onChange(event.target.value)} autoFocus={typing} placeholder="whisper-1" maxLength={LIMITS.model} autoComplete="off" spellCheck={false} />
      {error && <p className="error" role="alert">{t('The list of models could not be loaded.')} {error}</p>}
      {empty && <p>{t('This service gives no list of models. Enter the name yourself if it needs one.')}</p>}
      {error && <Button kind="quiet" size="small" icon="retry" label={t('Try again')} onPress={retry} />}
      {models.length > 0 && <Button kind="quiet" size="small" label={t('Pick from the list')} onPress={() => setTyping(false)} />}
    </div>
  )
}
