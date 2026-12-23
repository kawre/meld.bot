import type { PressProps, RowProps } from '../design/contract'
import { Icon, type IconName } from './Icon'
import { names } from './names'
import { Press, type PressExtras } from './Press'

type Props = RowProps<IconName> & Pick<PressProps, 'label' | 'disabled'> & Omit<PressExtras, 'title'> & {
  /** `small` w menu i listach do wyboru, `medium` z twarzą albo dopiskiem. */
  size?: 'small' | 'medium'
  danger?: boolean
}

/** Klikalny wiersz listy albo menu. */
export function Row({ title, note, icon, lead, trail, selected, size = 'medium', danger, children, className, ...rest }: Props) {
  return (
    <Press className={names('ui-row', className)} data-size={size} data-selected={selected || undefined} data-danger={danger} {...rest}>
      {icon ? <Icon name={icon} size={size === 'small' ? 16 : 17} /> : lead}
      {children ?? (
        <span className="ui-row-text">
          <span className="ui-row-title">{title}</span>
          {note && <small>{note}</small>}
        </span>
      )}
      {trail}
    </Press>
  )
}
