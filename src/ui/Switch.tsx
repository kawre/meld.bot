import type { ComponentProps } from 'react'
import type { SwitchProps } from '../design/contract'

/** Przełącznik z opisem. Wartość czyta formularz pod `name`. */
export function Switch({ label, note, ...rest }: SwitchProps & Omit<ComponentProps<'input'>, 'type' | 'role'>) {
  return (
    <label className="ui-switch">
      <span>
        {label}
        {note && <small>{note}</small>}
      </span>
      <input type="checkbox" role="switch" {...rest} />
    </label>
  )
}
