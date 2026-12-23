import type { ReactNode } from 'react'
import type { ButtonKind, ButtonProps } from '../design/contract'
import { Icon, type IconName } from './Icon'
import { names } from './names'
import { Spinner } from './Spinner'
import { Press, type PressExtras } from './Press'

const icons = { tiny: 14, small: 15, medium: 17, large: 19 }

type Props = Omit<ButtonProps<IconName>, 'kind'> & PressExtras & {
  /** `link` is an underlined word in a sentence. */
  kind?: ButtonKind | 'link'
  danger?: boolean
}

/** A button with a label. */
export function Button({ label, about, icon, lead, trail, kind = 'strong', size = 'medium', busy, disabled, danger, className, ...rest }: Props) {
  const start: ReactNode = icon ? <Icon name={icon} size={icons[size]} /> : lead
  return (
    <Press
      className={names('ui-button', className)}
      data-kind={kind}
      data-size={size}
      data-danger={danger}
      label={about}
      disabled={disabled || busy}
      aria-busy={busy}
      {...rest}
    >
      {start}
      <span>{label}</span>
      {trail}
      {busy && <Spinner />}
    </Press>
  )
}
