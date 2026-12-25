import { useState } from 'react'
import { LIMITS } from '../../core/dictation'
import { t } from '../../src/i18n'
import { removeDictation, saveDictation } from '../../src/lib/api'
import { maySendSecrets } from '../../src/lib/server'
import { useDictationSettings } from '../../src/lib/useDictationSettings'
import type { Dictation as Settings, Status } from '../../src/types'
import { useConversations } from './chats'
import { Action, Problem } from './Panel'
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

function Form({ status, settings, onDone }: { status: Status; settings: Settings; onDone(settings: Settings): void }) {
  const { connection, online } = useConversations()
  const [draft, set] = useState({ url: settings.url, key: '', model: settings.model, language: settings.language })
  const safe = maySendSecrets(status, status.vault, connection.origin)
  return <>
    <Field above code keyboardType="url" label={t('Address of the service')} placeholder="https://api.example.com/v1" maxLength={LIMITS.url} value={draft.url} onChangeText={url => set({ ...draft, url })} />
    <Label muted>{t('After /v1 Meldbot adds /audio/transcriptions by itself. An http:// address works only in a private network, e.g. Tailscale. For a service elsewhere, enter the key again.')}</Label>
    {safe
      ? <Field above code secureTextEntry label={t('API key (if needed)')} placeholder={settings.key ? t('Saved. Enter a new one to change it') : undefined} maxLength={LIMITS.key} value={draft.key} onChangeText={key => set({ ...draft, key })} />
      : <Label muted>{t('Use HTTPS or Tailscale to send secrets.')}</Label>}
    <Field above code label={t('Model (if needed)')} placeholder="whisper-1" maxLength={LIMITS.model} value={draft.model} onChangeText={model => set({ ...draft, model })} />
    <Field above code label={t('Language you speak, e.g. en (empty: any)')} maxLength={LIMITS.language} value={draft.language} onChangeText={language => set({ ...draft, language })} />
    <Action label={t('Save')} disabled={!online || !draft.url.trim()} work={async () => onDone(await saveDictation(draft, connection))} />
    {settings.url !== '' && <Action danger label={t('Remove')} disabled={!online} work={async () => onDone(await removeDictation(connection))} />}
  </>
}
