import { useState } from 'react'
import { View } from 'react-native'
import { LIMITS, SPEECH } from '../../core/dictation'
import { t } from '../../src/i18n'
import { removeDictation, removeSpeech, saveDictation, saveSpeech } from '../../src/lib/api'
import { maySendSecrets } from '../../src/lib/server'
import { type DictationModels, useDictationModels } from '../../src/lib/useDictationModels'
import { useDictationSettings, useSpeechSettings } from '../../src/lib/useDictationSettings'
import type { Dictation as Settings, SpeechSettings, Status } from '../../src/types'
import { useConversations } from './chats'
import { Action, Group, Problem } from './Panel'
import { colors } from './theme'
import { Button } from './ui/Button'
import { Card } from './ui/Card'
import { Field } from './ui/Field'
import { Icon } from './ui/Icon'
import { Label } from './ui/Label'
import { Row } from './ui/Row'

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

function Model({ found, value, onChange }: { found: DictationModels; value: string; onChange(value: string): void }) {
  const { models, error, loading, empty, retry } = found
  const [open, setOpen] = useState(false)
  const [typing, setTyping] = useState(false)
  const unlisted = value !== '' && !models.some(({ id }) => id === value)
  const name = value || t('Chosen by the service')

  if (loading || (models.length > 0 && !typing)) {
    const pick = (next: string) => {
      onChange(next)
      setOpen(false)
    }
    return <View style={{ gap: 6 }}>
      <Label kind="subheadline" muted>{t('Model')}</Label>
      <Card>
        <Row size="medium" label={`${t('Model')}: ${name}`} title={name} expanded={open} disabled={loading}
          trail={<Icon name="chevronDown" size={16} color={colors.muted} />} onPress={() => setOpen(!open)} />
        {open && !loading && <>
          <Row size="medium" title={t('Chosen by the service')} selected={value === ''} onPress={() => pick('')} />
          {models.map(({ id, live }) => <Row key={id} size="medium" title={live ? t('{name} · live text', { name: id }) : id} selected={id === value} onPress={() => pick(id)} />)}
          <Row size="medium" title={t('Another model…')} onPress={() => {
            setOpen(false)
            setTyping(true)
          }} />
        </>}
      </Card>
      {loading && <Label kind="footnote" muted>{t('Checking the models of this service…')}</Label>}
      {models.some(({ id, live }) => live && id === value) && <Label kind="footnote" muted>{t('With this model the words appear in the message field while you speak.')}</Label>}
      {!loading && unlisted && <Label kind="footnote" muted>{t('This service does not list {name}, so dictation may not work with it.', { name: value })}</Label>}
    </View>
  }
  return <View style={{ gap: 6 }}>
    <Field above code label={t('Model (if needed)')} placeholder="whisper-1" maxLength={LIMITS.model} value={value} onChangeText={onChange} autoFocus={typing} />
    {error !== '' && <>
      <Problem message={t('The list of models could not be loaded.')} />
      <Problem message={error} />
      <Button kind="soft" size="medium" icon="retry" label={t('Try again')} onPress={retry} />
    </>}
    {empty && <Label kind="footnote" muted>{t('This service gives no list of models. Enter the name yourself if it needs one.')}</Label>}
    {models.length > 0 && <Button kind="soft" size="medium" label={t('Pick from the list')} onPress={() => setTyping(false)} />}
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
    <Field above code label={t('Language you speak, e.g. en (empty: any)')} maxLength={LIMITS.language} value={draft.language} onChangeText={language => set({ ...draft, language })} />
    <Action label={t('Save')} disabled={!online || !draft.url.trim()} work={async () => onDone(await saveDictation(draft, connection))} />
    {settings.url !== '' && <Action danger label={t('Remove')} disabled={!online} work={async () => onDone(await removeDictation(connection))} />}
  </>
}
