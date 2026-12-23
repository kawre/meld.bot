import { useState } from 'react'
import { languages, t } from '../i18n'
import { chooseLanguage, readChoice } from '../i18n/web'
import type { Theme } from '../types'
import { Button } from '../ui/Button'
import { Sheet } from '../ui/Sheet'

type Props = {
  theme: Theme
  onTheme(theme: Theme): void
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
export function UserSettings({ theme, onTheme, onLock, onClose }: Props) {
  const [language, setLanguage] = useState(readChoice)
  return (
    <Sheet title={t('User settings')} onClose={onClose}>
      <div className="ui-sheet-content">
        <p>{t('Only on this device.')}</p>
        <div className="themes" role="group" aria-label={t('Theme')}>
          {themes.map(({ value, label, icon }) => (
            <Button key={value} kind="quiet" size="tiny" icon={icon} label={t(label)} pressed={theme === value} onPress={() => onTheme(value)} />
          ))}
        </div>
        <div className="themes" role="group" aria-label={t('Language')}>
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
      </div>
      {onLock && (
        <div className="ui-sheet-actions">
          <Button label={t('Lock on this device')} onPress={onLock} />
        </div>
      )}
    </Sheet>
  )
}
