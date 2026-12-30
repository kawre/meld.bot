import { type FormEvent, type KeyboardEvent, type PointerEvent, useRef, useState, type WheelEvent } from 'react'
import { t } from '../i18n'
import { inputOfKey, textInputs } from '../lib/desktop'
import { useDesktop } from '../lib/useDesktop'
import { useVisible } from '../lib/usePresent'
import { Button } from '../ui/Button'
import { Field } from '../ui/Field'
import { Sheet } from '../ui/Sheet'
import { Spinner } from '../ui/Spinner'

const DRAG = 6
const WHEEL = 100
const HOLD = 500
const MOVE_PAUSE = 100
const notes = {
  agents: 'You are only watching. To click and type, choose "I control".',
  elsewhere: 'You are controlling from another device. Choose "I control" to do it here.',
  mine: 'You are in control. Meld Bot waits with the browser until you give it back.',
} as const
const buttons = ['left', 'middle', 'right'] as const

export function DesktopButton({ safe }: { safe: boolean }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <Button kind="quiet" size="tiny" icon="computer" className="desktop-button" label={t('Show the whole computer')} onPress={() => setOpen(true)} />
      {open && <Desktop safe={safe} onClose={() => setOpen(false)} />}
    </>
  )
}

function Desktop({ safe, onClose }: { safe: boolean; onClose(): void }) {
  const { image, problem, mode, control, send } = useDesktop(useVisible())
  const active = safe && mode === 'mine'
  const down = useRef<{ x: number; y: number; left: number; top: number; time: number }>(undefined)
  const wheel = useRef(0)
  const moved = useRef(0)
  const [text, setText] = useState('')

  const place = ({ clientX, clientY, currentTarget }: { clientX: number; clientY: number; currentTarget: Element }) => {
    const box = currentTarget.getBoundingClientRect()
    const within = (value: number) => Math.min(Math.max(value, 0), 0.9999)
    return { x: within((clientX - box.left) / box.width), y: within((clientY - box.top) / box.height) }
  }
  const press = (event: PointerEvent<HTMLImageElement>) => {
    event.currentTarget.setPointerCapture(event.pointerId)
    down.current = { ...place(event), left: event.clientX, top: event.clientY, time: Date.now() }
  }
  const move = (event: PointerEvent<HTMLImageElement>) => {
    if (down.current || event.pointerType === 'touch' || Date.now() - moved.current < MOVE_PAUSE) return
    moved.current = Date.now()
    send({ action: 'move', ...place(event) })
  }
  const release = (event: PointerEvent<HTMLImageElement>) => {
    const start = down.current
    down.current = undefined
    if (!start) return
    const at = place(event)
    const { x, y } = start
    const touch = event.pointerType === 'touch'
    if (Math.hypot(event.clientX - start.left, event.clientY - start.top) > DRAG) {
      if (!touch) return event.button === 0 ? send({ action: 'drag', x, y, toX: at.x, toY: at.y }) : undefined
      const steps = Math.max(-20, Math.min(20, Math.round((start.top - event.clientY) / 20)))
      return steps !== 0 ? send({ action: 'scroll', x, y, steps }) : undefined
    }
    send({ action: 'click', x, y, button: touch && Date.now() - start.time > HOLD ? 'right' : buttons[event.button] ?? 'left' })
  }
  const scroll = (event: WheelEvent<HTMLImageElement>) => {
    wheel.current += event.deltaMode === 1 ? event.deltaY * 33 : event.deltaY
    const steps = Math.max(-20, Math.min(20, Math.trunc(wheel.current / WHEEL)))
    if (steps === 0) return
    wheel.current = 0
    send({ action: 'scroll', ...place(event), steps })
  }
  const type = (event: KeyboardEvent) => {
    if (event.key === 'Tab' && event.shiftKey) return
    const input = inputOfKey({ ...pick(event), isComposing: event.nativeEvent.isComposing, getModifierState: (name) => event.nativeEvent.getModifierState(name) })
    if (!input) return
    event.preventDefault()
    event.stopPropagation()
    send(input)
  }
  const submit = (event: FormEvent) => {
    event.preventDefault()
    send(...textInputs(text))
    setText('')
  }

  return (
    <Sheet wide title={t("Meld Bot's computer")} onClose={onClose}>
      <div className="desktop">
        {safe && (
          <div className="desktop-modes" role="group" aria-label={t('Who controls the computer')}>
            <Button kind="quiet" size="tiny" icon="agent" label={t('Meld Bot controls')} pressed={mode === 'agents'} onPress={() => control(false)} disabled={mode === 'elsewhere'} />
            <Button kind="quiet" size="tiny" icon="user" label={t('I control')} pressed={mode === 'mine'} onPress={() => control(true)} />
          </div>
        )}
        <div
          className="desktop-screen"
          data-active={active}
          role="application"
          tabIndex={0}
          data-autofocus
          aria-label={t("The screen of Meld Bot's computer")}
          onKeyDown={active ? type : undefined}
          onPaste={active ? (event) => {
            event.preventDefault()
            send(...textInputs(event.clipboardData.getData('text/plain')))
          } : undefined}
        >
          {image ? (
            <img
              src={image}
              alt=""
              draggable={false}
              {...(active && {
                onPointerDown: press, onPointerMove: move, onPointerUp: release, onWheel: scroll,
                onPointerCancel: () => (down.current = undefined),
                onContextMenu: (event) => event.preventDefault(),
              })}
            />
          ) : !problem && <Spinner size="large" label={t('Loading…')} />}
        </div>
        <p role="status">{problem ?? t(safe ? notes[mode] : 'You can only watch: this network is not encrypted.')}</p>
        {active && (
          <form className="desktop-keys" onSubmit={submit}>
            <Field bare label={t('Type on the computer')} placeholder={t('Type on the computer')} value={text} autoComplete="off" autoCapitalize="none" spellCheck={false} onChange={(event) => setText(event.target.value)} />
            <Button submit size="tiny" label={t('Type')} disabled={!text} />
            <Button kind="quiet" size="tiny" label="Enter" onPress={() => send({ action: 'key', key: 'Enter' })} />
            <Button kind="quiet" size="tiny" label="⌫" about={t('Delete a character')} onPress={() => send({ action: 'key', key: 'Backspace' })} />
            <Button kind="quiet" size="tiny" label="Esc" onPress={() => send({ action: 'key', key: 'Escape' })} />
          </form>
        )}
      </div>
    </Sheet>
  )
}

const pick = ({ key, ctrlKey, altKey, metaKey, shiftKey }: KeyboardEvent) => ({ key, ctrlKey, altKey, metaKey, shiftKey })
