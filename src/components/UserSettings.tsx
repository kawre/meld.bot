import { useState } from 'react'
import { languages, t } from '../i18n'
import { chooseLanguage, readChoice } from '../i18n/web'
import { noticeLevels, noticeLevelsNote } from '../lib/notices'
import type { Theme } from '../types'
import { Button } from '../ui/Button'
import { Sheet } from '../ui/Sheet'
import { Switch } from '../ui/Switch'

type Props = {
  theme: Theme
  onTheme(theme: Theme): void
  technical: boolean
  onTechnical(on: boolean): void
  notifications?: { on: boolean; disabled: boolean; note: string; toggle(on: boolean): Promise<void>; all?: boolean; choose?(all: boolean): void }
  /** Missing when the server needs no code. */
  onLock?(): void
  onClose(): void
}

const themes = [
  { value: 'system', label: 'System', icon: 'computer' },
  { value: 'light', label: 'Light', icon: 'light' },
  { value: 'dark', label: 'Dark', icon: 'dark' },
] as const

const choices = [{ value: 'system', name: '' }, ...languages] as const

/** Things that concern only the person at this device. The rest is changed in the server settings. */
export function UserSettings({ theme, onTheme, technical, onTechnical, notifications, onLock, onClose }: Props) {
  const [language, setLanguage] = useState(readChoice)
  return (
    <Sheet title={t('User settings')} onClose={onClose}>
      <div className="ui-sheet-content preferences">
        <p>{t('Only on this device.')}</p>
        <div className="themes" role="group" aria-label={t('Theme')}>
          <strong>{t('Theme')}</strong>
          {themes.map(({ value, label, icon }) => (
            <Button key={value} kind="quiet" size="tiny" className="theme-option" icon={icon} label={t(label)} pressed={theme === value} onPress={() => onTheme(value)} />
          ))}
        </div>
        <div className="themes" role="group" aria-label={t('Language')}>
          <strong>{t('Language')}</strong>
          {choices.map(({ value, name }) => (
            <Button
              key={value}
              kind="quiet"
              size="tiny"
              label={name || t('System')}
              pressed={language === value}
              onPress={() => {
                setLanguage(value)
                chooseLanguage(value)
              }}
            />
          ))}
        </div>
        <Switch label={t('Show technical actions')} note={t('Commands, searches, files and other steps of the work.')} checked={technical} onChange={({ target }) => onTechnical(target.checked)} />
        {notifications && <Switch label={t('Notifications')} note={notifications.note} checked={notifications.on} disabled={notifications.disabled} onChange={({ target }) => void notifications.toggle(target.checked)} />}
        {notifications?.choose && (
          <div className="themes notice-levels" role="group" aria-label={t('Which notifications')} aria-describedby="notice-levels">
            <strong>{t('Which notifications')}</strong>
            {noticeLevels.map(({ all, label }) => (
              <Button key={label} kind="quiet" size="tiny" label={t(label)} pressed={notifications.all === all} onPress={() => notifications.choose?.(all)} />
            ))}
            <p id="notice-levels">{t(noticeLevelsNote)}</p>
          </div>
        )}
      </div>
      {onLock && (
        <div className="ui-sheet-actions">
          <Button kind="soft" label={t('Lock on this device')} onPress={onLock} />
        </div>
      )}
    </Sheet>
  )
}
