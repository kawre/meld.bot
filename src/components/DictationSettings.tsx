import { useState } from 'react'
import { LIMITS } from '../../core/dictation.js'
import { t } from '../i18n'
import { removeDictation, saveDictation } from '../lib/api'
import { maySendSecrets } from '../lib/server'
import { useDictationSettings } from '../lib/useDictationSettings'
import { useTask } from '../lib/useSignIn'
import type { Status } from '../types'
import { Button } from '../ui/Button'
import { Field } from '../ui/Field'
import { Spinner } from '../ui/Spinner'
import { SaveForm } from './SaveForm'

export function DictationSettings({ status, online }: { status: Status; online: boolean }) {
  const { settings, setSettings, error, loading } = useDictationSettings(online)
  const [version, setVersion] = useState(0)
  const [sure, setSure] = useState(false)
  const { busy, problem, run } = useTask()
  const safe = maySendSecrets(status, status.vault, location.origin)

  return (
    <div className="ui-sheet-content">
      <p>{t('Speak instead of typing. The microphone in the message field records up to 5 minutes, and this server sends the recording to the speech recognition service you choose. It can be your own, if it works like the one from OpenAI.')}</p>
      <p>{t('Everything here applies to all devices connected to this server.')}</p>
      {settings && !settings.url && <p>{t('Without a service, only browsers with their own speech recognition offer dictation.')}</p>}
      {!online && <p>{t('No connection to the server. Changes cannot be saved now.')}</p>}
      {(error || problem) && <p className="error" role="alert">{error || problem}</p>}
      {loading && <div className="loading"><Spinner label={t('Loading…')} /></div>}
      {settings && (
        <SaveForm
          key={version}
          inline
          action={t('Save')}
          disabled={!online || busy}
          onSave={async (field) => {
            setSettings(await saveDictation({ url: field('url'), key: field('key'), model: field('model'), language: field('language') }))
            setSure(false)
          }}
          extra={settings.url && (
            <Button
              kind="quiet" size="small" danger disabled={!online || busy} label={sure ? t('Remove anyway') : t('Remove')}
              onPress={() => (sure ? void run(async () => {
                setSettings(await removeDictation())
                setSure(false)
                setVersion((now) => now + 1)
              }) : setSure(true))}
            />
          )}
        >
          <Field key={`url ${settings.url}`} above label={t('Address of the service')} name="url" defaultValue={settings.url} placeholder="https://api.example.com/v1" maxLength={LIMITS.url} required autoComplete="off" spellCheck={false} />
          <p>{t('After /v1 Meldbot adds /audio/transcriptions by itself. An http:// address works only in a private network, e.g. Tailscale. For a service elsewhere, enter the key again.')}</p>
          {safe
            ? <Field above type="password" label={t('API key (if needed)')} name="key" placeholder={settings.key ? t('Saved. Enter a new one to change it') : undefined} maxLength={LIMITS.key} autoComplete="new-password" />
            : <p>{t('Use HTTPS or Tailscale to send secrets.')}</p>}
          <Field above label={t('Model (if needed)')} name="model" defaultValue={settings.model} placeholder="whisper-1" maxLength={LIMITS.model} autoComplete="off" spellCheck={false} />
          <Field above label={t('Language you speak, e.g. en (empty: any)')} name="language" defaultValue={settings.language} maxLength={LIMITS.language} autoComplete="off" spellCheck={false} />
        </SaveForm>
      )}
    </div>
  )
}
