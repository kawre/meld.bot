import type { ComponentProps } from 'react'
import type { FieldProps } from '../design/contract'
import { names } from './names'

type Own = FieldProps & {
  /** Nazwę widać nad polem. */
  above?: boolean
  size?: 'small' | 'medium'
}
type Line = Own & { multiline?: false } & Omit<ComponentProps<'input'>, 'size' | 'aria-label'>
type Area = Own & { multiline: true } & Omit<ComponentProps<'textarea'>, 'aria-label'>

/** Pole tekstowe; `multiline` rośnie razem z tekstem. */
export function Field({ label, bare, above, size = 'medium', multiline, className, ...rest }: Line | Area) {
  const common = {
    ...rest,
    className: names('ui-input', className),
    'aria-label': above ? undefined : label,
    'data-size': size,
    'data-bare': bare,
  }
  const input = multiline ? <textarea {...(common as ComponentProps<'textarea'>)} /> : <input {...(common as ComponentProps<'input'>)} />
  return above ? <label className="ui-field">{label}{input}</label> : input
}
