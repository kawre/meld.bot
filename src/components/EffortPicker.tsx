import { useRef, useState } from 'react'
import { t } from '../i18n'
import { nameOfEffort, useEffort } from '../lib/useEffort'
import { useDismiss } from '../lib/useDismiss'
import type { Provider, Status } from '../types'
import { Button } from '../ui/Button'
import { Icon } from '../ui/Icon'
import { Row } from '../ui/Row'

type Props = { provider?: Provider; status: Status; think: boolean; onStatus(status: Status): void }

export function EffortPicker({ provider, status, think, onStatus }: Props) {
  const [open, setOpen] = useState(false)
  const area = useRef<HTMLDivElement>(null)
  const { field, busy, problem, pick } = useEffort(provider, status.rev, onStatus)
  useDismiss(open, area, () => setOpen(false))
  if (!provider || !field?.options) return null

  const name = nameOfEffort(think ? 'high' : field.value)
  const about = `${t('Effort')} · ${provider.label}: ${name}`
  if (!status.editable) return <span className="effort-name" title={about}>{name}</span>
  const back = () => area.current?.querySelector('button')?.focus()

  async function choose(effort: string) {
    if (!await pick(effort)) return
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
              pressed={effort === field.value}
              selected={effort === field.value}
              aria-disabled={busy}
              trail={effort === field.value && <Icon name="check" size={15} />}
              onPress={() => void choose(effort)}
            />
          ))}
          <p>{t('Longer thinking always uses high effort')}</p>
          {problem && <p role="alert">{problem}</p>}
        </div>
      )}
    </div>
  )
}
