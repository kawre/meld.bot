import type { EmptyProps } from '../design/contract'
import { Icon, type IconName } from './Icon'

/** An empty list: an icon and one sentence. */
export function Empty({ icon, text }: EmptyProps<IconName>) {
  return (
    <div className="ui-empty" role="status">
      <Icon name={icon} size={24} />
      <span>{text}</span>
    </div>
  )
}
