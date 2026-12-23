import { SlidersHorizontal } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { type AgentId, useAgent } from '../lib/agents'
import { cachedDetails, problemOf, useDetails } from '../lib/useAccounts'
import type { Status } from '../types'
import { Avatar } from './Agents'
import { ModelIcon } from './ModelIcon'

type Props = { agent: AgentId; status: Status | null; onSettings(): void }

/** Nazwa agenta, która po najechaniu rozwija się w kartę z jego kontem i modelem. */
export function Island({ agent, status, onSettings }: Props) {
  const [open, setOpen] = useState(false)
  const [expanded, setExpanded] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const { name, role } = useAgent(agent)
  const job = status?.agents[agent]
  const provider = status?.providers.find(({ id }) => id === job?.provider)
  const answer = useDetails(open && status?.editable && provider?.dynamic ? provider.id : null)
  const error = answer instanceof Error ? answer : null
  const details = provider && (error ? undefined : cachedDetails(provider.id))
  const models = details?.fields.model
  const model = job?.model || models?.value

  // Krótka zwłoka, żeby karta nie migała, gdy kursor tylko przelatuje.
  const later = (value: boolean, delay: number) => {
    clearTimeout(timer.current)
    timer.current = setTimeout(() => setOpen(value), delay)
  }
  useEffect(() => () => clearTimeout(timer.current), [])

  // Rozsuwająca się karta przesuwa awatar pod kursorem. Reagujemy dopiero na nowe najechanie.
  useEffect(() => {
    if (!open) {
      setExpanded(false)
      return
    }
    let cancelled = false
    const transitions = root.current!.getAnimations()
    Promise.allSettled(transitions.map((animation) => animation.finished)).then(() => {
      if (!cancelled) setExpanded(true)
    })
    return () => { cancelled = true }
  }, [open])

  useEffect(() => {
    if (!open) return
    const outside = ({ target }: PointerEvent) => !root.current?.contains(target as Node) && setOpen(false)
    const escape = ({ key }: KeyboardEvent) => key === 'Escape' && setOpen(false)
    document.addEventListener('pointerdown', outside)
    document.addEventListener('keydown', escape)
    return () => {
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('keydown', escape)
    }
  }, [open])

  return (
    <div
      ref={root}
      className="island"
      data-open={open}
      onPointerEnter={({ pointerType }) => pointerType === 'mouse' && later(true, 90)}
      onPointerLeave={({ pointerType }) => pointerType === 'mouse' && later(false, 180)}
      onBlur={({ relatedTarget }) => relatedTarget && !root.current?.contains(relatedTarget) && setOpen(false)}
    >
      <button
        className="island-head"
        aria-expanded={open}
        aria-controls="island-card"
        onClick={({ nativeEvent, detail }) => {
          clearTimeout(timer.current)
          // Mysz już rozwinęła kartę samym najechaniem, więc klik jej nie zwija.
          const mouse = detail > 0 && (nativeEvent as PointerEvent).pointerType === 'mouse'
          setOpen(mouse || !open)
        }}
      >
        <Avatar size={26} agent={agent} glance={open && expanded ? 'avatar' : 'off'} />
        <span>
          {name}
          <small>{role}</small>
        </span>
      </button>
      <div className="island-card" id="island-card" inert={!open}>
        <div>
          <dl>
            <dt>Konto</dt>
            <dd data-error={Boolean(error)}>
              {error && provider ? problemOf(error, provider) : [provider?.label, details?.plan].filter(Boolean).join(' · ') || 'Brak połączenia'}
            </dd>
            <dt>Model</dt>
            <dd className="with-icon">
              {provider && <ModelIcon provider={provider.id} model={model} size={15} />}
              {models?.options.find(({ value }) => value === model)?.name ?? (model || 'Domyślny')}
            </dd>
            {job?.think && (
              <>
                <dt>Myślenie</dt>
                <dd>Zawsze dłuższe</dd>
              </>
            )}
          </dl>
          {status?.editable && (
            <button
              className="island-more"
              onClick={() => {
                setOpen(false)
                onSettings()
              }}
            >
              <SlidersHorizontal size={15} /> Ustawienia agenta
            </button>
          )}
        </div>
      </div>
    </div>
  )
}
