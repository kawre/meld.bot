import { Fragment, useEffect, useEffectEvent, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react'
import { useDismiss } from '../lib/useDismiss'
import { Field } from '../ui/Field'
import { Icon, type IconName } from '../ui/Icon'
import { Round } from '../ui/Round'
import { Row } from '../ui/Row'

export type MenuItem = {
  id?: string
  label: string
  icon: IconName
  run(): void
  /** Menu zostaje otwarte: pokazuje dalszy ciąg albo pozwala powtórzyć ruch. */
  stay?: boolean
  /** Ma dalszy ciąg, więc otwiera go też strzałka w prawo. */
  more?: boolean
  off?: boolean
  checked?: boolean
  multiple?: boolean
  danger?: boolean
  /** Pytanie, na które trzeba odpowiedzieć drugim kliknięciem. */
  sure?: string
  /** Kreska nad pozycją. */
  apart?: boolean
}

type Props = {
  x: number
  y: number
  label: string
  items: MenuItem[]
  /** Pole na nazwę zamiast listy. */
  naming?: { value: string; action: string; save(name: string): void }
  /** Otwarte z klawiatury: od razu wybrana jest pierwsza pozycja. */
  keyboard: boolean
  onBack?(): void
  /** `refocus`: fokus ma wrócić tam, skąd otwarto menu. */
  onClose(refocus: boolean): void
}

const GAP = 8

/** Menu przy kursorze. Zmianę widoku (lista, dalszy ciąg, nazwa) robi rodzic przez `key`. */
export function ContextMenu({ x, y, label, items, naming, keyboard, onBack, onClose }: Props) {
  const box = useRef<HTMLDivElement>(null)
  const [asked, setAsked] = useState<string | null>(null)

  // Treść zmienia rozmiar w trakcie, więc po każdej zmianie menu na nowo mieści się w oknie.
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
    // Lista pod spodem odjechałaby od menu.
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
    // Esc oddaje fokus i zamyka samo menu, a nie panel pod nim.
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
      // Kursor i strzałki wskazują tę samą pozycję.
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
          <Field size="small" name="name" label="Nazwa grupy" placeholder="Nazwa grupy" defaultValue={naming.value} maxLength={32} autoComplete="off" />
          <Round submit icon="check" label={naming.action} />
        </form>
      ) : (
        <>
          {onBack && (
            <Row size="small" role="menuitem" className="menu-back" icon="chevronLeft" title={label} onPress={onBack} />
          )}
          {items.map((item) => (
            <Fragment key={item.id ?? item.label}>
              {item.apart && <hr />}
              <Row
                size="small"
                role={item.multiple ? 'menuitemcheckbox' : item.checked === undefined ? 'menuitem' : 'menuitemradio'}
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
