import type { RoundKind, RoundProps } from '../design/contract'
import { round } from '../design/tokens'
import { Icon, type IconName } from './Icon'
import { names } from './names'
import { Press, type PressExtras } from './Press'

type Props = Omit<RoundProps<IconName>, 'kind'> & Omit<PressExtras, 'title'> & {
  /** `accent` ma kolor agenta otwartej rozmowy. */
  kind?: RoundKind | 'accent'
  /** Podpowiedź po najechaniu, gdy mówi więcej niż nazwa. */
  hint?: string
}

/** Okrągły przycisk z samą ikoną. */
export function Round({ icon, label, kind = 'plain', size = 'medium', hint = label, className, ...rest }: Props) {
  return (
    <Press className={names('ui-round', className)} data-kind={kind} data-size={size} label={label} title={hint} {...rest}>
      <Icon name={icon} size={round[size].icon} bold={kind === 'strong' || kind === 'accent'} />
    </Press>
  )
}
