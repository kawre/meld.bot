import { T3_CODE } from '../design/brands'
import { Icon } from '../ui/Icon'

export function AdapterIcon({ kind, label }: { kind: string; label?: string }) {
  const logo = kind === 't3code'
  return (
    <i className="adapter-icon" data-kind={logo ? kind : undefined} {...(label ? { role: 'img', 'aria-label': label, title: label } : { 'aria-hidden': true })}>
      {logo ? (
        <svg width="32" height="32" viewBox="0 0 128 128">
          <path fill="currentColor" d={T3_CODE} />
        </svg>
      ) : (
        <Icon name="command" size={18} />
      )}
    </i>
  )
}

/** What a task runs in: a workflow, or another program with coding agents. */
export const ToolIcon = ({ workflow, kind = '', label }: { workflow?: string; kind?: string; label?: string }) =>
  workflow ? <i className="adapter-icon" {...(label ? { role: 'img', 'aria-label': label, title: label } : { 'aria-hidden': true })}><Icon name="workflow" size={18} /></i> : <AdapterIcon kind={kind} label={label} />
