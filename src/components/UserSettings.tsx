import type { Theme } from '../types'
import { Button } from '../ui/Button'
import { Sheet } from '../ui/Sheet'

type Props = {
  theme: Theme
  onTheme(theme: Theme): void
  /** Brak, gdy serwer nie wymaga kodu. */
  onLock?(): void
  onClose(): void
}

const themes = [
  { value: 'system', label: 'Systemowy', icon: 'computer' },
  { value: 'light', label: 'Jasny', icon: 'light' },
  { value: 'dark', label: 'Ciemny', icon: 'dark' },
] as const

/** To, co dotyczy tylko osoby przy tym urządzeniu. Resztę zmienia się w ustawieniach serwera. */
export function UserSettings({ theme, onTheme, onLock, onClose }: Props) {
  return (
    <Sheet title="Ustawienia użytkownika" onClose={onClose}>
      <div className="ui-sheet-content">
        <p>Tylko na tym urządzeniu.</p>
        <div className="themes" role="group" aria-label="Motyw">
          {themes.map(({ value, label, icon }) => (
            <Button key={value} kind="quiet" size="tiny" icon={icon} label={label} pressed={theme === value} onPress={() => onTheme(value)} />
          ))}
        </div>
      </div>
      {onLock && (
        <div className="ui-sheet-actions">
          <Button label="Zablokuj na tym urządzeniu" onPress={onLock} />
        </div>
      )}
    </Sheet>
  )
}
