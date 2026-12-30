import { type FocusEvent, type KeyboardEvent, useEffectEvent, useId, useLayoutEffect, useRef, useState } from 'react'
import { row, titlebar } from '../design/tokens'
import { t } from '../i18n'
import { modelsOf } from '../lib/models'
import { plainProblem } from '../lib/technical'
import { type Account, problemOf } from '../lib/useAccounts'
import type { Assignment, Status } from '../types'
import { Icon } from '../ui/Icon'
import { Press } from '../ui/Press'
import { Row } from '../ui/Row'
import { Spinner } from '../ui/Spinner'
import { ModelIcon } from './ModelIcon'

type Props = {
  status: Status
  accounts: Account[]
  value: Assignment
  onChange(value: Assignment): void
  chat?: { name: string; common?: Assignment; own: boolean; step?: boolean; onReset(): void }
}

/** Distance of the list from its button and from the edge of the screen. */
const gap = 6
const edge = 12
/** The accounts above the models, with the padding around both. */
const head = 58
const chatHead = 138
const chatWidth = 320

type Place = { up: boolean; left: number; width: number; offset: number; height: number }

/** The list opens where the longest one fits, so it stays on the same side for every account. */
function placeAt(anchor: HTMLElement, longest: number, inChat: boolean): Place {
  const { left: start, width: own, top, bottom } = anchor.getBoundingClientRect()
  const width = inChat ? Math.min(chatWidth, innerWidth - 2 * edge) : own
  const left = inChat ? Math.max(edge, Math.min(start - 8, innerWidth - edge - width)) : start
  const below = innerHeight - bottom - gap - edge
  const above = top - gap - titlebar
  const height = head + (inChat ? chatHead : 0) + Math.min(7, Math.max(3, longest)) * row.desktop.small
  const up = below < height && above > below
  return { up, left, width, offset: gap + (up ? innerHeight - top : bottom), height: Math.min(height, up ? above : below) }
}

/** The current model and a list to change it: accounts side by side, with the models of one of them. */
export function ModelPicker({ status, accounts, value, onChange, chat }: Props) {
  const { groups, model, name, provider } = modelsOf(status, accounts, value)
  const tabs = status.providers.flatMap((provider) => {
    const account = accounts.find((item) => item.provider.id === provider.id)
    const models = groups.find((group) => group.provider.id === provider.id)?.models
    return account || models ? [{ provider, models, error: account?.error }] : []
  })
  const [place, setPlace] = useState<Place | null>(null)
  const [picked, setPicked] = useState(value.provider)
  const shown = tabs.find(({ provider }) => provider.id === picked) ?? tabs[0]
  const anchor = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const layer = useRef<HTMLDivElement>(null)
  const id = useId()
  const open = place !== null

  const measure = () => setPlace(placeAt(anchor.current!, Math.max(0, ...tabs.map(({ models }) => models?.length ?? 0)), Boolean(chat)))
  const onResize = useEffectEvent(measure)
  const close = () => layer.current?.hidePopover()
  const options = () => [...layer.current!.querySelectorAll<HTMLElement>('[role="option"], .picker-common .ui-row')]
  const focusTab = () => layer.current!.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]')?.focus()
  const focusModel = () => {
    const all = options()
    const target = all.find((item) => item.ariaSelected === 'true' || item.ariaPressed === 'true') ?? all[0]
    if (target) target.focus()
    else focusTab()
  }

  useLayoutEffect(() => {
    if (!open) return
    // The browser gives focus back to what had it before opening, and Safari does not focus a pressed button.
    trigger.current!.focus()
    if (!layer.current!.matches(':popover-open')) layer.current!.showPopover()
    focusModel()
    addEventListener('resize', onResize)
    return () => removeEventListener('resize', onResize)
  }, [open])

  // Another account keeps focus on the same level: among the models or among the accounts.
  const inModels = useRef(false)
  useLayoutEffect(() => {
    if (!open) return
    if (inModels.current) focusModel()
    else focusTab()
  }, [picked])

  function show(next: string, models: boolean) {
    inModels.current = models
    setPicked(next)
  }

  function onKey(event: KeyboardEvent) {
    const all = options()
    const at = all.indexOf(document.activeElement as HTMLElement)
    const side = { ArrowRight: 1, ArrowLeft: -1 }[event.key]
    const step = { ArrowDown: 1, ArrowUp: -1 }[event.key]
    if (side && shown) show(tabs[(tabs.indexOf(shown) + side + tabs.length) % tabs.length].provider.id, at >= 0)
    else if (step && at < 0) focusModel()
    else if (step) all[(at + step + all.length) % all.length].focus()
    else if (event.key === 'Home') all[0]?.focus()
    else if (event.key === 'End') all.at(-1)?.focus()
    // The browser may count the list and the window under it as one, and close both.
    else if (event.key === 'Escape') close()
    else return
    event.preventDefault()
  }

  function onBlur({ relatedTarget, currentTarget }: FocusEvent) {
    if (relatedTarget && !currentTarget.contains(relatedTarget)) close()
  }

  const chosen = chat && !chat.own ? -1 : shown?.models?.findIndex((item) => shown.provider.id === value.provider && item.value === model) ?? -1

  const title = t(chat?.step ? 'Model in this step' : 'Model in this chat')
  const common = chat?.common && modelsOf(status, accounts, chat.common)
  const toggle = () => {
    if (open) return close()
    show(value.provider, true)
    measure()
  }

  return (
    <div className={chat ? 'chat-model' : 'picker'} ref={anchor}>
      {chat ? <Press
        ref={trigger}
        data-own={chat.own || undefined}
        label={t(chat.step ? 'Model in this step: {name}' : 'Model in this chat: {name}', { name: chat.name })}
        title={chat.own ? t(chat.step ? 'Set only for this step' : 'Set only for this chat') : title}
        aria-haspopup="dialog"
        aria-expanded={open}
        onPress={toggle}
      >
        <ModelIcon provider={value.provider} model={model} size={13} />
        <span>{chat.name}</span>
        <Icon name={open ? 'chevronDown' : 'chevronUp'} size={12} />
      </Press> : <Row
        ref={trigger}
        className="picker-current"
        label={`Model: ${name}`}
        aria-haspopup="dialog"
        aria-expanded={open}
        lead={<ModelIcon provider={value.provider} model={model} size={20} />}
        title={name}
        note={provider}
        trail={<Icon name="chevronDown" />}
        onPress={toggle}
      />}
      {place && (
        // Covers the whole screen, so a click outside closes only the list and not the window under it.
        <div
          ref={layer}
          className="picker-layer"
          popover="auto"
          // Without it a press outside would move focus to the window, and that press would close the window too.
          tabIndex={-1}
          role="dialog"
          aria-label={t('Pick a model')}
          onToggle={(event) => event.newState === 'closed' && setPlace(null)}
          onClick={(event) => event.target === event.currentTarget && close()}
          onKeyDown={onKey}
          onBlur={onBlur}
        >
          <div
            className="ui-menu picker-menu"
            data-up={place.up || undefined}
            style={{ left: place.left, width: place.width, height: place.height, [place.up ? 'bottom' : 'top']: place.offset }}
          >
            {shown ? (
              <>
                <div className="picker-tabs" role="tablist" aria-label={t('Subscriptions')}>
                  {tabs.map(({ provider, error }) => (
                    <Press
                      key={provider.id}
                      role="tab"
                      id={`${id}-${provider.id}`}
                      label={error ? `${provider.label}: ${problemOf(error, provider)}` : undefined}
                      aria-selected={provider === shown.provider}
                      aria-controls={`${id}-models`}
                      tabIndex={provider === shown.provider ? 0 : -1}
                      onPress={() => show(provider.id, false)}
                    >
                      {/* A warning takes the icon's place, so that three accounts fit side by side on a phone. */}
                      {error ? <Icon name="warning" size={15} /> : <ModelIcon provider={provider.id} size={15} />}
                      <span>{provider.label}</span>
                    </Press>
                  ))}
                </div>
                <div className="picker-models" role="tabpanel" id={`${id}-models`} aria-labelledby={`${id}-${shown.provider.id}`}>
                  {shown.models ? (
                    <div role="listbox" aria-label={shown.provider.label}>
                      {shown.models.map((item, index) => (
                        <Row
                          key={item.value}
                          size="small"
                          role="option"
                          aria-selected={index === chosen}
                          selected={index === chosen}
                          tabIndex={index === Math.max(0, chosen) ? 0 : -1}
                          title={item.name}
                          trail={index === chosen && <Icon name="check" size={15} />}
                          onPress={() => {
                            onChange({ provider: shown.provider.id, model: item.value })
                            close()
                          }}
                        />
                      ))}
                    </div>
                  ) : shown.error ? (
                    <div className="picker-problem">
                      <strong>{problemOf(shown.error, shown.provider)}</strong>
                      <p>{shown.error.code === 'missing' || shown.error.code === 'setup' ? t('Connect an account in the server settings first.') : plainProblem(shown.error.message).text}</p>
                    </div>
                  ) : (
                    <div className="loading"><Spinner label={t('Checking…')} /></div>
                  )}
                </div>
              </>
            ) : (
              <p className="picker-problem">{t('Connect an account in the server settings first.')}</p>
            )}
            {chat && (
              <div className="picker-common">
                <strong>{title}</strong>
                <Row
                  size="small"
                  title={t('Same as Meld Bot')}
                  note={[common?.name, common?.provider].filter(Boolean).join(' · ')}
                  pressed={!chat.own}
                  selected={!chat.own}
                  trail={!chat.own && <Icon name="check" size={15} />}
                  onPress={() => {
                    if (chat.own) chat.onReset()
                    close()
                  }}
                />
                <p>{chat.step ? t('Applies from the next run. The memory and instructions of Meld Bot stay.') : t('Applies from the next reply. The chat and the memory stay.')}</p>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
