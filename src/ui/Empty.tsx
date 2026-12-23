import type { EmptyProps } from '../design/contract'
import { Icon, type IconName } from './Icon'

/** Pusta lista: ikona i jedno zdanie. */
export function Empty({ icon, text }: EmptyProps<IconName>) {
  return (
    <div className="ui-empty" role="status">
      <Icon name={icon} size={24} />
      <span>{text}</span>
    </div>
  )
}
