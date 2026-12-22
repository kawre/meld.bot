import { Check, ChevronLeft, ChevronRight } from 'lucide-react'
import { Fragment, useEffect, useEffectEvent, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'

export type MenuItem = {
  label: string
  icon: ReactNode
  run(): void
  /** Menu zostaje otwarte: pokazuje dalszy ciąg albo pozwala powtórzyć ruch. */
  stay?: boolean
  /** Ma dalszy ciąg, więc otwiera go też strzałka w prawo. */
  more?: boolean
  off?: boolean
  checked?: boolean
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

  const close = useEffectEvent(onClose)
  useEffect(() => {
    // Przycisk, który otworzył menu, sam je zamyka.
    const outside = ({ target }: Event) =>
      !(target instanceof Element && (box.current?.contains(target) || target.closest('[aria-haspopup]'))) && close(false)
    const leave = () => close(false)
    addEventListener('pointerdown', outside, true)
    addEventListener('wheel', outside, { capture: true, passive: true })
    addEventListener('blur', leave)
    addEventListener('resize', leave)
    return () => {
      removeEventListener('pointerdown', outside, true)
      removeEventListener('wheel', outside, true)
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
    // Esc zamyka samo menu, a nie panel pod nim.
    event.stopPropagation()
  }

  return (
    <div
      ref={box}
      className="menu context-menu"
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
          <input name="name" aria-label="Nazwa grupy" placeholder="Nazwa grupy" defaultValue={naming.value} maxLength={32} autoComplete="off" />
          <button aria-label={naming.action} title={naming.action}>
            <Check size={16} />
          </button>
        </form>
      ) : (
        <>
          {onBack && (
            <button type="button" role="menuitem" className="menu-back" onClick={onBack}>
              <ChevronLeft size={16} />
              {label}
            </button>
          )}
          {items.map((item) => (
            <Fragment key={item.label}>
              {item.apart && <hr />}
              <button
                type="button"
                role={item.checked === undefined ? 'menuitem' : 'menuitemradio'}
                aria-checked={item.checked}
                aria-disabled={item.off}
                data-more={item.more}
                data-danger={item.danger}
                onClick={() => choose(item)}
              >
                {item.icon}
                <span>{asked === item.label ? item.sure : item.label}</span>
                {item.more && <ChevronRight size={15} />}
                {item.checked && <Check size={15} />}
              </button>
            </Fragment>
          ))}
        </>
      )}
    </div>
  )
}
