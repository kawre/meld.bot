import { useState } from 'react'
import { View } from 'react-native'
import { LIMITS } from '../../core/dictation'
import { t } from '../../src/i18n'
import { removeDictation, saveDictation } from '../../src/lib/api'
import { maySendSecrets } from '../../src/lib/server'
import { languageChoices, speaks } from '../../src/lib/spokenLanguages'
import { type DictationModels, useDictationModels } from '../../src/lib/useDictationModels'
import { useDictationSettings } from '../../src/lib/useDictationSettings'
import type { Dictation as Settings, Status } from '../../src/types'
import { useConversations } from './chats'
import { Action, Problem } from './Panel'
import { PickOrType } from './PickOrType'
import { Button } from './ui/Button'
import { Field } from './ui/Field'
import { Label } from './ui/Label'

export function Dictation({ status }: { status: Status }) {
  const { connection, online } = useConversations()
  const { settings, setSettings, error, loading } = useDictationSettings(!!online, connection)
  return <>
    <Label muted>{t('Speak instead of typing. The microphone in the message field records up to 5 minutes, and this server sends the recording to the speech recognition service you choose. It can be your own, if it works like the one from OpenAI.')}</Label>
    <Label muted>{t('Everything here applies to all devices connected to this server.')}</Label>
    <Problem message={error} />
    {loading && <Label>{t('Loading…')}</Label>}
    {settings && <Form key={JSON.stringify(settings)} status={status} settings={settings} onDone={setSettings} />}
  </>
}

function Model({ found: { models, error, loading, empty, retry }, value, onChange }: { found: DictationModels; value: string; onChange(value: string): void }) {
  const chosen = models.find(({ id }) => id === value)
  return <View style={{ gap: 6 }}>
    <PickOrType label={t('Model')} typeLabel={t('Model (if needed)')} value={value} none={t('Chosen by the service')} other={t('Another model…')}
      options={models.map(({ id, live }) => ({ value: id, label: live ? t('{name} · live text', { name: id }) : id }))}
      loading={loading} placeholder="whisper-1" maxLength={LIMITS.model} onChange={onChange} />
    {loading && <Label kind="footnote" muted>{t('Checking the models of this service…')}</Label>}
    {chosen?.live && <Label kind="footnote" muted>{t('With this model the words appear in the message field while you speak.')}</Label>}
    {models.length > 0 && value !== '' && !chosen && <Label kind="footnote" muted>{t('This service does not list {name}, so dictation may not work with it.', { name: value })}</Label>}
    {error !== '' && <>
      <Problem message={`${t('The list of models could not be loaded.')} ${error}`} />
      <Button kind="soft" size="medium" icon="retry" label={t('Try again')} onPress={retry} />
    </>}
    {empty && <Label kind="footnote" muted>{t('This service gives no list of models. Enter the name yourself if it needs one.')}</Label>}
  </View>
}

function Language({ known, value, onChange }: { known?: string[]; value: string; onChange(value: string): void }) {
  return <View style={{ gap: 6 }}>
    <PickOrType label={t('Language you speak')} typeLabel={t('Language you speak, e.g. en (empty: any)')} value={value} none={t('Any language')} other={t('Another language…')}
      options={languageChoices(known)} maxLength={LIMITS.language} onChange={onChange} />
    {!speaks(known, value) && <Label kind="footnote" muted>{t('The chosen model does not list this language, so dictation may not work.')}</Label>}
  </View>
}

function Form({ status, settings, onDone }: { status: Status; settings: Settings; onDone(settings: Settings): void }) {
  const { connection, online } = useConversations()
  const [draft, set] = useState({ url: settings.url, key: '', model: settings.model, language: settings.language })
  const found = useDictationModels(settings.url, !!online, connection)
  const safe = maySendSecrets(status, status.vault, connection.origin)
  return <>
    <Field above code keyboardType="url" label={t('Address of the service')} placeholder="https://api.example.com/v1" maxLength={LIMITS.url} value={draft.url} onChangeText={url => set({ ...draft, url })} onBlur={() => found.ask({ url: draft.url })} />
    <Label muted>{t('After /v1 Meldbot adds /audio/transcriptions by itself. An http:// address works only in a private network, e.g. Tailscale. For a service elsewhere, enter the key again.')}</Label>
    {safe
      ? <Field above code secureTextEntry label={t('API key (if needed)')} placeholder={settings.key ? t('Saved. Enter a new one to change it') : undefined} maxLength={LIMITS.key} value={draft.key} onChangeText={key => set({ ...draft, key })} onBlur={() => found.ask({ key: draft.key })} />
      : <Label muted>{t('Use HTTPS or Tailscale to send secrets.')}</Label>}
    <Model found={found} value={draft.model} onChange={model => set({ ...draft, model })} />
    <Language known={found.models.find(({ id }) => id === draft.model)?.languages} value={draft.language} onChange={language => set({ ...draft, language })} />
    <Action label={t('Save')} disabled={!online || !draft.url.trim()} work={async () => onDone(await saveDictation(draft, connection))} />
    {settings.url !== '' && <Action danger label={t('Remove')} disabled={!online} work={async () => onDone(await removeDictation(connection))} />}
  </>
}
