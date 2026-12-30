import { useRef, useState } from 'react'
import { t } from '../i18n'
import { nameOfEffort, useEffort } from '../lib/useEffort'
import { useDismiss } from '../lib/useDismiss'
import type { Provider, Status } from '../types'
import { Button } from '../ui/Button'
import { Icon } from '../ui/Icon'
import { Row } from '../ui/Row'

type Props = { provider?: Provider; status: Status; think: boolean; onStatus(status: Status): void; own?: { effort?: string; step?: boolean; onPick(effort: string): void }; shared?: boolean }

export function EffortPicker({ provider, status, think, onStatus, own, shared }: Props) {
  const [open, setOpen] = useState(false)
  const area = useRef<HTMLDivElement>(null)
  const { field, busy, problem, pick } = useEffort(provider, status.rev, onStatus)
  useDismiss(open, area, () => setOpen(false))
  if (!provider || !field?.options) return null

  const value = own?.effort ?? field.value
  const name = nameOfEffort(think ? 'high' : value)
  const about = `${t('Effort')} · ${provider.label}: ${name}`
  if (!status.editable) return <span className="effort-name" title={about}>{name}</span>
  const back = () => area.current?.querySelector('button')?.focus()

  async function choose(effort: string) {
    if (own) own.onPick(effort)
    else if (!await pick(effort)) return
    if (area.current?.contains(document.activeElement)) back()
    setOpen(false)
  }

  return (
    <div className="effort-picker" ref={area} onKeyDown={(event) => event.key === 'Escape' && open && back()}>
      <Button
        kind="quiet"
        size="tiny"
        label={name}
        about={about}
        trail={<Icon name={open ? 'chevronDown' : 'chevronUp'} size={12} />}
        aria-haspopup="true"
        aria-expanded={open}
        onPress={() => setOpen(!open)}
      />
      {open && (
        <div className="ui-menu" role="group" aria-label={`${t('Effort')} · ${provider.label}`} aria-busy={busy}>
          <strong>{t('Effort')} · {provider.label}</strong>
          {field.options.map((effort) => (
            <Row
              key={effort}
              size="small"
              title={nameOfEffort(effort)}
              pressed={effort === value}
              selected={effort === value}
              aria-disabled={busy}
              trail={effort === value && <Icon name="check" size={15} />}
              onPress={() => void choose(effort)}
            />
          ))}
          {(own || shared) && <p>{own ? t(own.step ? 'Applies to this step only.' : 'Applies to this chat only.') : t('Applies to every chat without a model of its own.')}</p>}
          {!own?.step && <p>{t('Longer thinking always uses high effort')}</p>}
          {problem && <p role="alert">{problem}</p>}
        </div>
      )}
    </div>
  )
}
