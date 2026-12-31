import { useState } from 'react'
import { LIMITS, SPEECH } from '../../core/dictation.js'
import { t } from '../i18n'
import { removeDictation, removeSpeech, saveDictation, saveSpeech } from '../lib/api'
import { maySendSecrets } from '../lib/server'
import { useDictationModels } from '../lib/useDictationModels'
import { useDictationSettings, useSpeechSettings } from '../lib/useDictationSettings'
import { useTask } from '../lib/useSignIn'
import type { Dictation, Status } from '../types'
import { Button } from '../ui/Button'
import { Field } from '../ui/Field'
import { Spinner } from '../ui/Spinner'
import { DictationLanguage, DictationModel } from './DictationModel'
import { SaveForm } from './SaveForm'

export function DictationSettings({ status, online }: { status: Status; online: boolean }) {
  const { settings, setSettings, error, loading } = useDictationSettings(online)
  const safe = maySendSecrets(status, status.vault, location.origin)

  return (
    <div className="ui-sheet-content">
      <p>{t('Speak instead of typing. The microphone in the message field records up to 5 minutes, and this server sends the recording to the speech recognition service you choose. It can be your own, if it works like the one from OpenAI.')}</p>
      <p>{t('Everything here applies to all devices connected to this server.')}</p>
      {settings && !settings.url && <p>{t('Without a service, only browsers with their own speech recognition offer dictation.')}</p>}
      {!online && <p>{t('No connection to the server. Changes cannot be saved now.')}</p>}
      {error && <p className="error" role="alert">{error}</p>}
      {loading && <div className="loading"><Spinner label={t('Loading…')} /></div>}
      {settings && <ServiceForm settings={settings} safe={safe} online={online} onDone={setSettings} />}
      {status.speech !== undefined && <ReadingSettings key={settings?.url} safe={safe} online={online} />}
    </div>
  )
}

function ServiceForm({ settings, safe, online, onDone }: { settings: Dictation; safe: boolean; online: boolean; onDone(settings: Dictation): void }) {
  const [version, setVersion] = useState(0)
  const [sure, setSure] = useState(false)
  const [model, setModel] = useState(settings.model)
  const [language, setLanguage] = useState(settings.language)
  const found = useDictationModels(settings.url, online)
  const { busy, problem, run } = useTask()
  const show = (next: Dictation) => {
    onDone(next)
    setModel(next.model)
    setLanguage(next.language)
    found.ask({ url: next.url, key: '' })
    setSure(false)
  }

  return (
    <>
      {problem && <p className="error" role="alert">{problem}</p>}
      <SaveForm
        key={version}
        inline
        action={t('Save')}
        disabled={!online || busy}
        onSave={async (field) => show(await saveDictation({ url: field('url'), key: field('key'), model, language }))}
        extra={settings.url && (
          <Button
            kind="quiet" size="small" danger disabled={!online || busy} label={sure ? t('Remove anyway') : t('Remove')}
            onPress={() => (sure ? void run(async () => {
              show(await removeDictation())
              setVersion((now) => now + 1)
            }) : setSure(true))}
          />
        )}
      >
        <Field key={`url ${settings.url}`} above label={t('Address of the service')} name="url" defaultValue={settings.url} onBlur={(event) => found.ask({ url: event.target.value })} placeholder="https://api.example.com/v1" maxLength={LIMITS.url} required autoComplete="off" spellCheck={false} />
        <p>{t('After /v1 Meldbot adds /audio/transcriptions by itself. An http:// address works only in a private network, e.g. Tailscale. For a service elsewhere, enter the key again.')}</p>
        {safe
          ? <Field above type="password" label={t('API key (if needed)')} name="key" onBlur={(event) => found.ask({ key: event.target.value })} placeholder={settings.key ? t('Saved. Enter a new one to change it') : undefined} maxLength={LIMITS.key} autoComplete="new-password" />
          : <p>{t('Use HTTPS or Tailscale to send secrets.')}</p>}
        <DictationModel found={found} value={model} onChange={setModel} />
        <DictationLanguage known={found.models.find(({ id }) => id === model)?.languages} value={language} onChange={setLanguage} />
      </SaveForm>
    </>
  )
}

function ReadingSettings({ safe, online }: { safe: boolean; online: boolean }) {
  const { settings, setSettings, error, loading } = useSpeechSettings(online)
  const { busy, problem, run } = useTask()
  return (
    <section className="reading-settings" aria-labelledby="reading-title">
      <h3 id="reading-title">{t('Reading aloud')}</h3>
      <p>{t('The speaker under a reply reads it aloud. This server can send the text to a speech service that works like the one from OpenAI. Without it, each device reads with its own voice.')}</p>
      {settings && <p>{!settings.on ? t('Now: the voice of the device.') : settings.url ? t('Now: the service below.') : t('Now: the same service as dictation.')}</p>}
      {(error || problem) && <p className="error" role="alert">{error || problem}</p>}
      {loading && <div className="loading"><Spinner label={t('Loading…')} /></div>}
      {settings && (
        <SaveForm
          inline
          action={t('Save')}
          disabled={!online || busy}
          onSave={async (field) => setSettings(await saveSpeech({ url: field('url'), key: field('key'), model: field('model'), voice: field('voice') }))}
          extra={settings.on && (
            <Button kind="quiet" size="small" disabled={!online || busy} label={t('Use the voice of the device')} onPress={() => void run(async () => setSettings(await removeSpeech()))} />
          )}
        >
          <Field above label={settings.shared ? t('Address of the service (empty: same as dictation)') : t('Address of the service')} name="url" defaultValue={settings.url} placeholder={settings.shared || 'https://api.example.com/v1'} maxLength={LIMITS.url} required={!settings.shared} autoComplete="off" spellCheck={false} />
          {safe
            ? <Field above type="password" label={t('API key (if needed)')} name="key" placeholder={settings.key ? t('Saved. Enter a new one to change it') : undefined} maxLength={LIMITS.key} autoComplete="new-password" />
            : <p>{t('Use HTTPS or Tailscale to send secrets.')}</p>}
          <Field above label={t('Model (if needed)')} name="model" defaultValue={settings.model} placeholder="tts-1" maxLength={LIMITS.model} autoComplete="off" spellCheck={false} />
          <Field above label={t('Voice (if needed)')} name="voice" defaultValue={settings.voice} placeholder="alloy" maxLength={SPEECH.voice} autoComplete="off" spellCheck={false} />
        </SaveForm>
      )}
    </section>
  )
}
