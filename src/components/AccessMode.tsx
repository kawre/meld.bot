import { useRef, useState } from 'react'
import { t } from '../i18n'
import { isWider, modes, nameOfMode } from '../lib/access'
import { useDismiss } from '../lib/useDismiss'
import type { Access } from '../types'
import { Button } from '../ui/Button'
import { Icon } from '../ui/Icon'
import { Row } from '../ui/Row'
import { Sheet } from '../ui/Sheet'

type Props = { mode: Access; safe: boolean; onChange(mode: Access): void }

export function AccessMode({ mode, safe, onChange }: Props) {
  const [open, setOpen] = useState(false)
  const [asking, setAsking] = useState(false)
  const area = useRef<HTMLDivElement>(null)
  useDismiss(open, area, () => setOpen(false))
  const name = t(nameOfMode(mode))
  const back = () => area.current?.querySelector('button')?.focus()

  function pick(next: Access) {
    setOpen(false)
    if (next === 'full' && mode !== 'full') return setAsking(true)
    back()
    if (next !== mode) onChange(next)
  }

  return (
    <div className="access-mode" ref={area} data-mode={mode} onKeyDown={(event) => event.key === 'Escape' && open && back()}>
      <Button
        kind="quiet"
        size="tiny"
        icon="consent"
        label={name}
        about={t('Permissions in this chat: {mode}', { mode: name })}
        trail={<Icon name={open ? 'chevronDown' : 'chevronUp'} size={12} />}
        aria-haspopup="true"
        aria-expanded={open}
        onPress={() => setOpen(!open)}
      />
      {open && (
        <div className="ui-menu" role="group" aria-label={t('Permissions in this chat')}>
          {modes.map(({ mode: one, name, about }) => (
            <Row
              key={one}
              title={t(name)}
              note={t(about)}
              pressed={one === mode}
              selected={one === mode}
              disabled={!safe && isWider(one, mode)}
              trail={one === mode ? <Icon name="check" size={15} /> : undefined}
              onPress={() => pick(one)}
            />
          ))}
          <p>{safe ? t('Applies to this chat only, also to a reply in progress.') : t('This network is not encrypted, so allow it in the app on your computer.')}</p>
        </div>
      )}
      {asking && (
        <Sheet compact title={t('Turn on full access?')} onClose={() => setAsking(false)}>
          <div className="ui-sheet-content access-warning">
            <p>{t('In this chat Meld Bot will run commands, use your apps and tokens, and change or delete things without asking you.')}</p>
            <p>{t('A page or a file can deceive an agent, so turn this on only for work you would let it do unwatched. You will still see every action in the chat, and you can go back at any time.')}</p>
          </div>
          <div className="ui-sheet-actions">
            <Button kind="soft" label={t('Cancel')} data-autofocus onPress={() => setAsking(false)} />
            <Button label={t('Turn on full access')} onPress={() => {
              setAsking(false)
              onChange('full')
            }} />
          </div>
        </Sheet>
      )}
    </div>
  )
}
