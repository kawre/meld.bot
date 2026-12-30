import { type KeyboardEvent, type ReactNode, useId, useState } from 'react'
import type { IconName } from '../ui/Icon'
import { Row } from '../ui/Row'
import { Sheet } from '../ui/Sheet'

export type Page<Id extends string> = { id: Id; label: string; icon: IconName; content(shown: boolean): ReactNode }

type Props<Id extends string> = {
  title: string
  pages: Page<Id>[]
  /** The page to open on; the first one when it is not there. */
  page: Id
  onClose(): void
}

/** A settings window with pages beside a quiet navigation. */
export function Pages<Id extends string>({ title, pages, page, onClose }: Props<Id>) {
  const [picked, pick] = useState(page)
  const id = useId()
  const shown = pages.some((one) => one.id === picked) ? picked : pages[0].id

  function move(event: KeyboardEvent<HTMLDivElement>) {
    const at = pages.findIndex((one) => one.id === shown)
    const to = {
      ArrowUp: at - 1,
      ArrowLeft: at - 1,
      ArrowDown: at + 1,
      ArrowRight: at + 1,
      Home: 0,
      End: pages.length - 1,
    }[event.key]
    if (to === undefined) return
    event.preventDefault()
    const next = (to + pages.length) % pages.length
    pick(pages[next].id)
    event.currentTarget.querySelectorAll<HTMLElement>('[role="tab"]')[next].focus()
  }

  return (
    <Sheet title={title} onClose={onClose}>
      <div className="settings">
        <div className="settings-nav" role="tablist" aria-label={title} onKeyDown={move}>
          {pages.map((one) => (
            <Row
              key={one.id}
              id={`${id}-${one.id}`}
              role="tab"
              onFocus={event => event.currentTarget.scrollIntoView({ block: 'nearest', inline: 'center' })}
              aria-selected={shown === one.id}
              aria-controls={`${id}-${one.id}-page`}
              tabIndex={shown === one.id ? 0 : -1}
              // Otherwise the window would focus a field on a hidden page.
              data-autofocus={shown === one.id || undefined}
              selected={shown === one.id}
              icon={one.icon}
              title={one.label}
              onPress={() => pick(one.id)}
            />
          ))}
        </div>
        {/* All pages stay mounted, so that switching keeps what was typed. */}
        {pages.map((one) => (
          <div key={one.id} className="settings-page" id={`${id}-${one.id}-page`} role="tabpanel" aria-labelledby={`${id}-${one.id}`} hidden={shown !== one.id}>
            <h3>{one.label}</h3>
            {one.content(shown === one.id)}
          </div>
        ))}
      </div>
    </Sheet>
  )
}
