import { LIMITS } from '../../core/dictation.js'
import { t } from '../i18n'
import { languageChoices, speaks } from '../lib/spokenLanguages'
import type { DictationModels } from '../lib/useDictationModels'
import { Button } from '../ui/Button'
import { PickOrType } from './PickOrType'

type Props = { found: DictationModels; value: string; onChange(value: string): void }

export function DictationModel({ found: { models, error, loading, empty, retry }, value, onChange }: Props) {
  const chosen = models.find(({ id }) => id === value)
  return (
    <div className="dictation-choice" aria-busy={loading}>
      <PickOrType
        label={t('Model')}
        typeLabel={t('Model (if needed)')}
        value={value}
        options={models.map(({ id, live }) => ({ value: id, label: live ? t('{name} · live text', { name: id }) : id }))}
        none={t('Chosen by the service')}
        other={t('Another model…')}
        loading={loading}
        placeholder="whisper-1"
        maxLength={LIMITS.model}
        onChange={onChange}
      />
      {loading && <p role="status">{t('Checking the models of this service…')}</p>}
      {chosen?.live && <p>{t('With this model the words appear in the message field while you speak.')}</p>}
      {models.length > 0 && value && !chosen && <p>{t('This service does not list {name}, so dictation may not work with it.', { name: value })}</p>}
      {error && <p className="error" role="alert">{t('The list of models could not be loaded.')} {error}</p>}
      {error && <Button kind="quiet" size="small" icon="retry" label={t('Try again')} onPress={retry} />}
      {empty && <p>{t('This service gives no list of models. Enter the name yourself if it needs one.')}</p>}
    </div>
  )
}

export function DictationLanguage({ known, value, onChange }: { known?: string[]; value: string; onChange(value: string): void }) {
  return (
    <div className="dictation-choice">
      <PickOrType
        label={t('Language you speak')}
        typeLabel={t('Language you speak, e.g. en (empty: any)')}
        value={value}
        options={languageChoices(known)}
        none={t('Any language')}
        other={t('Another language…')}
        maxLength={LIMITS.language}
        onChange={onChange}
      />
      {!speaks(known, value) && <p>{t('The chosen model does not list this language, so dictation may not work.')}</p>}
    </div>
  )
}
