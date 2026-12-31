import type { ComponentProps } from 'react'
import { Icon } from './Icon'

type Props = Omit<ComponentProps<'select'>, 'onChange' | 'children' | 'className'> & {
  label: string
  options: { value: string; label: string }[]
  onChange(value: string): void
}

export function Select({ label, options, onChange, ...rest }: Props) {
  return (
    <label className="ui-field">
      {label}
      <span className="ui-select">
        <select {...rest} className="ui-input" onChange={(event) => onChange(event.target.value)}>
          {options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
        </select>
        <Icon name="chevronDown" size={16} />
      </span>
    </label>
  )
}
