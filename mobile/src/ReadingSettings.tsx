import { useState } from 'react'
import { View } from 'react-native'
import { LIMITS, SPEECH } from '../../core/dictation'
import { t } from '../../src/i18n'
import { removeSpeech, saveSpeech } from '../../src/lib/api'
import { maySendSecrets } from '../../src/lib/server'
import { useSpeechSettings } from '../../src/lib/useDictationSettings'
import { useVoices, useVoiceSample, type Voices } from '../../src/lib/useVoices'
import type { SpeechSettings, Status } from '../../src/types'
import { useConversations } from './chats'
import { Action, Problem } from './Panel'
import { PickOrType } from './PickOrType'
import { player } from './reading'
import { Button } from './ui/Button'
import { Field } from './ui/Field'
import { Label } from './ui/Label'

type Draft = { url: string; key: string; model: string; voice: string }

export function ReadingSettings({ status }: { status: Status }) {
  const { connection, online } = useConversations()
  const { settings, setSettings, error, loading } = useSpeechSettings(!!online, connection)
  return <>
    <Label muted>{t('Hold a reply to have it read aloud. This server can send the text to a speech service that works like the one from OpenAI. Without it, each device reads with its own voice.')}</Label>
    <Label muted>{t('Everything here applies to all devices connected to this server.')}</Label>
    {settings && <Label muted>{!settings.on ? t('Now: the voice of the device.') : settings.url ? t('Now: the service below.') : t('Now: the same service as dictation.')}</Label>}
    <Problem message={error} />
    {loading && <Label>{t('Loading…')}</Label>}
    {settings && <Form key={JSON.stringify(settings)} status={status} settings={settings} onDone={setSettings} />}
  </>
}

function Voice({ found: { voices, error, loading, empty, retry }, draft, ready, onChange }: { found: Voices; draft: Draft; ready: boolean; onChange(voice: string): void }) {
  const { connection } = useConversations()
  const sample = useVoiceSample(player, draft, connection)
  return <View style={{ gap: 6 }}>
    <PickOrType label={t('Voice')} typeLabel={t('Voice (if needed)')} value={draft.voice} none={t('Chosen by the service')} other={t('Another voice…')}
      options={voices.map(({ id, name }) => ({ value: id, label: name }))} loading={loading} placeholder="alloy" maxLength={SPEECH.voice} onChange={onChange} />
    {loading && <Label kind="footnote" muted>{t('Checking the voices of this service…')}</Label>}
    {voices.length > 0 && draft.voice !== '' && !voices.some(({ id }) => id === draft.voice) && <Label kind="footnote" muted>{t('This service does not list {name}, so it may read with another voice.', { name: draft.voice })}</Label>}
    {error !== '' && <>
      <Problem message={`${t('The list of voices could not be loaded.')} ${error}`} />
      <Button kind="soft" size="medium" icon="retry" label={t('Try again')} onPress={retry} />
    </>}
    {empty && <Label kind="footnote" muted>{t('This service gives no list of voices. Enter the name yourself if it needs one.')}</Label>}
    {sample.playing || sample.loading
      ? <Button kind="soft" size="medium" icon="stop" label={sample.loading ? t('Preparing the voice…') : t('Stop reading')} onPress={sample.stop} />
      : <Button kind="soft" size="medium" icon="speaker" label={t('Listen to a sample')} disabled={!ready} onPress={sample.start} />}
    <Problem message={sample.problem} />
  </View>
}

function Form({ status, settings, onDone }: { status: Status; settings: SpeechSettings; onDone(settings: SpeechSettings): void }) {
  const { connection, online } = useConversations()
  const [draft, set] = useState<Draft>({ url: settings.url, key: '', model: settings.model, voice: settings.voice })
  const found = useVoices(settings.url, settings.shared, !!online, connection)
  const safe = maySendSecrets(status, status.vault, connection.origin)
  const ready = !!online && (draft.url.trim() !== '' || settings.shared !== '')
  return <>
    <Voice found={found} draft={draft} ready={ready} onChange={voice => set({ ...draft, voice })} />
    <View style={{ gap: 6 }}>
      <PickOrType label={t('Model')} typeLabel={t('Model (if needed)')} value={draft.model} none={t('Chosen by the service')} other={t('Another model…')}
        options={found.models.map(id => ({ value: id, label: id }))} loading={found.loading} placeholder="tts-1" maxLength={LIMITS.model} onChange={model => set({ ...draft, model })} />
    </View>
    <Field above code keyboardType="url" label={settings.shared ? t('Address of the service (empty: same as dictation)') : t('Address of the service')} placeholder={settings.shared || 'https://api.example.com/v1'} maxLength={LIMITS.url} value={draft.url} onChangeText={url => set({ ...draft, url })} onBlur={() => found.ask({ url: draft.url })} />
    {safe
      ? <Field above code secureTextEntry label={t('API key (if needed)')} placeholder={settings.key ? t('Saved. Enter a new one to change it') : undefined} maxLength={LIMITS.key} value={draft.key} onChangeText={key => set({ ...draft, key })} onBlur={() => found.ask({ key: draft.key })} />
      : <Label muted>{t('Use HTTPS or Tailscale to send secrets.')}</Label>}
    <Action label={t('Save')} disabled={!ready} work={async () => onDone(await saveSpeech(draft, connection))} />
    {settings.on && <Action label={t('Use the voice of the device')} disabled={!online} work={async () => onDone(await removeSpeech(connection))} />}
  </>
}
