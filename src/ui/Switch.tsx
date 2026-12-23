import type { ComponentProps } from 'react'
import type { SwitchProps } from '../design/contract'

/** A switch with a label. The form reads its value under `name`. */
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
