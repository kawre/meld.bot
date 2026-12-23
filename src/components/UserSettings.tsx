import { Monitor, Moon, Sun } from 'lucide-react'
import type { Theme } from '../types'
import { Modal } from './Modal'

type Props = {
  theme: Theme
  onTheme(theme: Theme): void
  /** Brak, gdy serwer nie wymaga kodu. */
  onLock?(): void
  onClose(): void
}

const themes = [
  { value: 'system', label: 'Systemowy', Icon: Monitor },
  { value: 'light', label: 'Jasny', Icon: Sun },
  { value: 'dark', label: 'Ciemny', Icon: Moon },
] as const

/** To, co dotyczy tylko osoby przy tym urządzeniu. Resztę zmienia się w ustawieniach serwera. */
export function UserSettings({ theme, onTheme, onLock, onClose }: Props) {
  return (
    <Modal title="Ustawienia użytkownika" onClose={onClose}>
      <div className="modal-content">
        <p>Tylko na tym urządzeniu.</p>
        <div className="themes" role="group" aria-label="Motyw">
          {themes.map(({ value, label, Icon }) => (
            <button key={value} type="button" aria-pressed={theme === value} onClick={() => onTheme(value)}>
              <Icon size={15} /> {label}
            </button>
          ))}
        </div>
      </div>
      {onLock && (
        <div className="modal-actions">
          <button type="button" className="primary" onClick={onLock}>
            Zablokuj na tym urządzeniu
          </button>
        </div>
      )}
    </Modal>
  )
}
