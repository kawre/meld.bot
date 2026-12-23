import { Fragment, useEffect, useEffectEvent, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react'
import { t } from '../i18n'
import { useDismiss } from '../lib/useDismiss'
import { Field } from '../ui/Field'
import { Icon, type IconName } from '../ui/Icon'
import { Round } from '../ui/Round'
import { Row } from '../ui/Row'

export type MenuItem = {
  label: string
  icon: IconName
  run(): void
  /** The menu stays open: it shows what comes next or lets you repeat the move. */
  stay?: boolean
  /** It leads further, so the right arrow opens it too. */
  more?: boolean
  off?: boolean
  checked?: boolean
  danger?: boolean
  /** A question that needs a second click as the answer. */
  sure?: string
  /** A line above the item. */
  apart?: boolean
}

type Props = {
  x: number
  y: number
  label: string
  items: MenuItem[]
  /** A name field instead of the list. */
  naming?: { value: string; action: string; save(name: string): void }
  /** Opened from the keyboard: the first item is selected right away. */
  keyboard: boolean
  onBack?(): void
  /** `refocus`: focus should return to where the menu was opened from. */
  onClose(refocus: boolean): void
}

const GAP = 8

/** A menu at the cursor. The parent switches the view (list, next step, name) through `key`. */
export function ContextMenu({ x, y, label, items, naming, keyboard, onBack, onClose }: Props) {
  const box = useRef<HTMLDivElement>(null)
  const [asked, setAsked] = useState<string | null>(null)

  // The content changes size along the way, so after each change the menu fits itself into the window again.
  useLayoutEffect(() => {
    const { style, offsetWidth: width, offsetHeight: height } = box.current!
    style.left = `${Math.max(GAP, Math.min(x, innerWidth - width - GAP))}px`
    style.top = `${Math.max(GAP, y + height > innerHeight - GAP ? Math.min(y - height, innerHeight - height - GAP) : y)}px`
  })

  useLayoutEffect(() => {
    const input = box.current!.querySelector('input')
    if (input) input.select()
    else (keyboard ? box.current!.querySelector<HTMLElement>('button:not(.menu-back)')! : box.current!).focus({ preventScroll: true })
  }, [])

  useDismiss(true, box, () => onClose(false))
  const close = useEffectEvent(onClose)
  useEffect(() => {
    // The list underneath would drift away from the menu.
    const scrolled = ({ target }: Event) => !box.current?.contains(target as Node) && close(false)
    const leave = () => close(false)
    addEventListener('wheel', scrolled, { passive: true })
    addEventListener('blur', leave)
    addEventListener('resize', leave)
    return () => {
      removeEventListener('wheel', scrolled)
      removeEventListener('blur', leave)
      removeEventListener('resize', leave)
    }
  }, [])

  function choose(item: MenuItem) {
    if (item.off) return
    if (item.sure && asked !== item.label) return setAsked(item.label)
    if (!item.stay) onClose(true)
    item.run()
  }

  function onKeyDown(event: KeyboardEvent) {
    const { key } = event
    const buttons = [...box.current!.querySelectorAll('button')]
    const at = buttons.indexOf(document.activeElement as HTMLButtonElement)
    if (key === 'Escape' || key === 'Tab') onClose(true)
    else if (naming) return
    else if (key === 'ArrowDown') buttons[(at + 1) % buttons.length].focus()
    else if (key === 'ArrowUp') buttons.at(at < 1 ? -1 : at - 1)!.focus()
    else if (key === 'Home') buttons[0].focus()
    else if (key === 'End') buttons.at(-1)!.focus()
    else if (key === 'ArrowLeft' && onBack) onBack()
    else if (key === 'ArrowRight' && document.activeElement?.hasAttribute('data-more')) buttons[at].click()
    else return
    event.preventDefault()
    // Esc gives focus back and closes the menu alone, not the panel beneath it.
    event.stopPropagation()
  }

  return (
    <div
      ref={box}
      className="ui-menu context-menu"
      role={naming ? 'dialog' : 'menu'}
      aria-label={label}
      tabIndex={-1}
      onKeyDown={onKeyDown}
      onContextMenu={(event) => !naming && event.preventDefault()}
      // The cursor and the arrows point at the same item.
      onPointerMove={({ target }) => !naming && (target as Element).closest('button')?.focus({ preventScroll: true })}
      onPointerLeave={() => !naming && box.current?.focus({ preventScroll: true })}
    >
      {naming ? (
        <form
          onSubmit={(event) => {
            event.preventDefault()
            const name = String(new FormData(event.currentTarget).get('name')).trim()
            if (!name) return
            onClose(true)
            naming.save(name)
          }}
        >
          <Field size="small" name="name" label={t('Group name')} placeholder={t('Group name')} defaultValue={naming.value} maxLength={32} autoComplete="off" />
          <Round submit icon="check" label={naming.action} />
        </form>
      ) : (
        <>
          {onBack && (
            <Row size="small" role="menuitem" className="menu-back" icon="chevronLeft" title={label} onPress={onBack} />
          )}
          {items.map((item) => (
            <Fragment key={item.label}>
              {item.apart && <hr />}
              <Row
                size="small"
                role={item.checked === undefined ? 'menuitem' : 'menuitemradio'}
                aria-checked={item.checked}
                aria-disabled={item.off}
                data-more={item.more}
                danger={item.danger}
                icon={item.icon}
                title={asked === item.label ? item.sure : item.label}
                trail={item.more ? <Icon name="chevronRight" size={15} /> : item.checked && <Icon name="check" size={15} />}
                onPress={() => choose(item)}
              />
            </Fragment>
          ))}
        </>
      )}
    </div>
  )
}
