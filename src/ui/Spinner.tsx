import type { SpinnerProps } from '../design/contract'

/** Something is on its way. Shows only after a moment, so that quick answers do not flash. */
export function Spinner({ label, size = 'small' }: SpinnerProps) {
  return <i className="ui-spinner" data-size={size} role={label ? 'status' : undefined} aria-label={label} aria-hidden={label ? undefined : true} />
}
