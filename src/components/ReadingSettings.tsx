import { useState } from 'react'
import { LIMITS, SPEECH } from '../../core/dictation.js'
import { t } from '../i18n'
import { removeSpeech, saveSpeech } from '../lib/api'
import { maySendSecrets } from '../lib/server'
import { useSpeechSettings } from '../lib/useDictationSettings'
import { useTask } from '../lib/useSignIn'
import { useVoices, useVoiceSample, type Voices } from '../lib/useVoices'
import { webPlayer } from '../lib/webPlayer'
import type { SpeechSettings, Status } from '../types'
import { Button } from '../ui/Button'
import { Field } from '../ui/Field'
import { Spinner } from '../ui/Spinner'
import { PickOrType } from './PickOrType'
import { SaveForm } from './SaveForm'

export function ReadingSettings({ status, online }: { status: Status; online: boolean }) {
  const { settings, setSettings, error, loading } = useSpeechSettings(online)
  const safe = maySendSecrets(status, status.vault, location.origin)

  return (
    <div className="ui-sheet-content">
      <p>{t('The speaker under a reply reads it aloud. This server can send the text to a speech service that works like the one from OpenAI. Without it, each device reads with its own voice.')}</p>
      <p>{t('Everything here applies to all devices connected to this server.')}</p>
      {settings && <p>{!settings.on ? t('Now: the voice of the device.') : settings.url ? t('Now: the service below.') : t('Now: the same service as dictation.')}</p>}
      {!online && <p>{t('No connection to the server. Changes cannot be saved now.')}</p>}
      {error && <p className="error" role="alert">{error}</p>}
      {loading && <div className="loading"><Spinner label={t('Loading…')} /></div>}
      {settings && <ReadingForm settings={settings} safe={safe} online={online} onDone={setSettings} />}
    </div>
  )
}

function ReadingForm({ settings, safe, online, onDone }: { settings: SpeechSettings; safe: boolean; online: boolean; onDone(settings: SpeechSettings): void }) {
  const [draft, setDraft] = useState({ url: settings.url, key: '', model: settings.model, voice: settings.voice })
  const found = useVoices(settings.url, settings.shared, online)
  const { busy, problem, run } = useTask()
  const change = (next: Partial<typeof draft>) => setDraft((now) => ({ ...now, ...next }))
  const show = (next: SpeechSettings) => {
    onDone(next)
    setDraft({ url: next.url, key: '', model: next.model, voice: next.voice })
    found.ask({ url: next.url, key: '' })
  }

  return (
    <>
      {problem && <p className="error" role="alert">{problem}</p>}
      <SaveForm
        inline
        action={t('Save')}
        disabled={!online || busy}
        onSave={async () => show(await saveSpeech(draft))}
        extra={settings.on && (
          <Button kind="quiet" size="small" disabled={!online || busy} label={t('Use the voice of the device')} onPress={() => void run(async () => show(await removeSpeech()))} />
        )}
      >
        <Voice found={found} draft={draft} ready={online && Boolean(draft.url.trim() || settings.shared)} onChange={(voice) => change({ voice })} />
        <div className="dictation-choice">
          <PickOrType
            label={t('Model')}
            typeLabel={t('Model (if needed)')}
            value={draft.model}
            options={found.models.map((id) => ({ value: id, label: id }))}
            none={t('Chosen by the service')}
            other={t('Another model…')}
            loading={found.loading}
            placeholder="tts-1"
            maxLength={LIMITS.model}
            onChange={(model) => change({ model })}
          />
        </div>
        <Field above label={settings.shared ? t('Address of the service (empty: same as dictation)') : t('Address of the service')} value={draft.url} onChange={(event) => change({ url: event.target.value })} onBlur={() => found.ask({ url: draft.url })} placeholder={settings.shared || 'https://api.example.com/v1'} maxLength={LIMITS.url} required={!settings.shared} autoComplete="off" spellCheck={false} />
        {safe
          ? <Field above type="password" label={t('API key (if needed)')} value={draft.key} onChange={(event) => change({ key: event.target.value })} onBlur={() => found.ask({ key: draft.key })} placeholder={settings.key ? t('Saved. Enter a new one to change it') : undefined} maxLength={LIMITS.key} autoComplete="new-password" />
          : <p>{t('Use HTTPS or Tailscale to send secrets.')}</p>}
      </SaveForm>
    </>
  )
}

type VoiceProps = {
  found: Voices
  draft: { url: string; key: string; model: string; voice: string }
  /** Whether there is a service to ask for a sample. */
  ready: boolean
  onChange(voice: string): void
}

function Voice({ found: { voices, error, loading, empty, retry }, draft, ready, onChange }: VoiceProps) {
  const sample = useVoiceSample(webPlayer, draft)
  return (
    <div className="dictation-choice" aria-busy={loading}>
      <PickOrType
        label={t('Voice')}
        typeLabel={t('Voice (if needed)')}
        value={draft.voice}
        options={voices.map(({ id, name }) => ({ value: id, label: name }))}
        none={t('Chosen by the service')}
        other={t('Another voice…')}
        loading={loading}
        placeholder="alloy"
        maxLength={SPEECH.voice}
        onChange={onChange}
      />
      {loading && <p role="status">{t('Checking the voices of this service…')}</p>}
      {voices.length > 0 && draft.voice && !voices.some(({ id }) => id === draft.voice) && <p>{t('This service does not list {name}, so it may read with another voice.', { name: draft.voice })}</p>}
      {error && <p className="error" role="alert">{t('The list of voices could not be loaded.')} {error}</p>}
      {error && <Button kind="quiet" size="small" icon="retry" label={t('Try again')} onPress={retry} />}
      {empty && <p>{t('This service gives no list of voices. Enter the name yourself if it needs one.')}</p>}
      {sample.playing || sample.loading
        ? <Button kind="soft" size="small" icon="stop" label={sample.loading ? t('Preparing the voice…') : t('Stop reading')} onPress={sample.stop} />
        : <Button kind="soft" size="small" icon="speaker" label={t('Listen to a sample')} disabled={!ready} onPress={sample.start} />}
      {sample.problem && <p className="error" role="alert">{sample.problem}</p>}
    </div>
  )
}
