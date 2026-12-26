import type { RoundKind, RoundProps } from '../design/contract'
import { round } from '../design/tokens'
import { Icon, type IconName } from './Icon'
import { names } from './names'
import { Press, type PressExtras } from './Press'
import { Spinner } from './Spinner'

type Props = Omit<RoundProps<IconName>, 'kind'> & Omit<PressExtras, 'title'> & {
  /** `accent` has the color of the open chat's agent. */
  kind?: RoundKind | 'accent'
  /** A hover tooltip, when it says more than the name. */
  hint?: string
}

/** A round button with just an icon. */
export function Round({ icon, label, kind = 'plain', size = 'medium', hint = label, busy, disabled, className, ...rest }: Props) {
  return (
    <Press className={names('ui-round', className)} data-kind={kind} data-size={size} label={label} title={hint} disabled={disabled || busy} aria-busy={busy} {...rest}>
      {busy ? <Spinner /> : <Icon name={icon} size={round[size].icon} bold={kind === 'strong' || kind === 'accent'} />}
    </Press>
  )
}
