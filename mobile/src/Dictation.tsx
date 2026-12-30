import { useState } from 'react'
import { LIMITS, SPEECH } from '../../core/dictation'
import { t } from '../../src/i18n'
import { removeDictation, removeSpeech, saveDictation, saveSpeech } from '../../src/lib/api'
import { maySendSecrets } from '../../src/lib/server'
import { useDictationSettings, useSpeechSettings } from '../../src/lib/useDictationSettings'
import type { Dictation as Settings, SpeechSettings, Status } from '../../src/types'
import { useConversations } from './chats'
import { Action, Group, Problem } from './Panel'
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
    {status.speech !== undefined && <Reading key={settings?.url} status={status} />}
  </>
}

function Reading({ status }: { status: Status }) {
  const { connection, online } = useConversations()
  const { settings, setSettings, error, loading } = useSpeechSettings(!!online, connection)
  return <Group title={t('Reading aloud')}>
    <Label muted>{t('Hold a reply to have it read aloud. This server can send the text to a speech service that works like the one from OpenAI. Without it, each device reads with its own voice.')}</Label>
    {settings && <Label muted>{!settings.on ? t('Now: the voice of the device.') : settings.url ? t('Now: the service below.') : t('Now: the same service as dictation.')}</Label>}
    <Problem message={error} />
    {loading && <Label>{t('Loading…')}</Label>}
    {settings && <ReadingForm key={JSON.stringify(settings)} status={status} settings={settings} onDone={setSettings} />}
  </Group>
}

function ReadingForm({ status, settings, onDone }: { status: Status; settings: SpeechSettings; onDone(settings: SpeechSettings): void }) {
  const { connection, online } = useConversations()
  const [draft, set] = useState({ url: settings.url, key: '', model: settings.model, voice: settings.voice })
  const safe = maySendSecrets(status, status.vault, connection.origin)
  return <>
    <Field above code keyboardType="url" label={settings.shared ? t('Address of the service (empty: same as dictation)') : t('Address of the service')} placeholder={settings.shared || 'https://api.example.com/v1'} maxLength={LIMITS.url} value={draft.url} onChangeText={url => set({ ...draft, url })} />
    {safe
      ? <Field above code secureTextEntry label={t('API key (if needed)')} placeholder={settings.key ? t('Saved. Enter a new one to change it') : undefined} maxLength={LIMITS.key} value={draft.key} onChangeText={key => set({ ...draft, key })} />
      : <Label muted>{t('Use HTTPS or Tailscale to send secrets.')}</Label>}
    <Field above code label={t('Model (if needed)')} placeholder="tts-1" maxLength={LIMITS.model} value={draft.model} onChangeText={model => set({ ...draft, model })} />
    <Field above code label={t('Voice (if needed)')} placeholder="alloy" maxLength={SPEECH.voice} value={draft.voice} onChangeText={voice => set({ ...draft, voice })} />
    <Action label={t('Save')} disabled={!online || (!draft.url.trim() && !settings.shared)} work={async () => onDone(await saveSpeech(draft, connection))} />
    {settings.on && <Action label={t('Use the voice of the device')} disabled={!online} work={async () => onDone(await removeSpeech(connection))} />}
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
