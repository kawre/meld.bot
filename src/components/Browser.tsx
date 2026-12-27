import { useState } from 'react'
import { t } from '../i18n'
import { agentOf, useAgents } from '../lib/agents'
import { browserText, stepText, useBrowser } from '../lib/useBrowser'
import { useVisible } from '../lib/usePresent'
import type { Action, BrowserStep } from '../types'
import { Button } from '../ui/Button'
import { Empty } from '../ui/Empty'
import { Icon } from '../ui/Icon'
import { Round } from '../ui/Round'
import { Press } from '../ui/Press'
import { Spinner } from '../ui/Spinner'
import { Sheet } from '../ui/Sheet'
import { Avatar } from './Agents'

type Props = {
  onDismiss?: () => void
  inline?: Action
  chat?: string
  /** The panel is open; a closed one does not download pictures. */
  open: boolean
  /** The server's agents have a browser. */
  available: boolean
}

/** The enlarged picture accepts clicks only during a handoff. */
export function Browser({ onDismiss, inline, chat, open, available }: Props) {
  const { collapsed, collapse, screens, screen, loading, image, lost, pick, control, notice } = useBrowser(chat, useVisible() && open && available, undefined, inline)
  const agents = useAgents()
  const [large, setLarge] = useState(false)

  if (inline && (!screen || screen.agent !== inline.agent || (!screen.url && !image))) return null
  if (!screen && loading) return <div className="loading"><Spinner size="large" label={t('Loading…')} /></div>
  if (!screen) {
    return <Empty icon="computer" text={t(browserText[!available ? 'none' : lost ? 'lost' : 'idle'])} />
  }
  const name = agentOf(agents, screen.agent).name
  const picture = image && <img src={image} alt={t('The page {name} has open', { name })} />
  const resume = control && <Button size="tiny" label={t('Return control')} onPress={() => void control()} />
  return (
    <section className={inline ? 'browser browser-inline' : 'browser'} aria-label={t('Browser')}>
      {inline && (
        <div className="browser-header">
          <Press className="browser-toggle" aria-expanded={!collapsed} onPress={() => collapse(!collapsed)}>
            <Icon name="computer" size={18} />
            <span>{name} · {control ? t('Waits for your help') : t('Browser')}</span>
            <Icon name={collapsed ? 'chevronDown' : 'chevronUp'} size={16} />
          </Press>
          <Round icon="close" label={t('Close')} onPress={onDismiss} />
        </div>
      )}
      {!collapsed && <>
        {!inline && screens.length > 1 && (
          <div className="browser-agents" role="group" aria-label={t('Whose browser')}>
            {screens.map(({ agent, steps }) => (
              <Button
                key={agent}
                kind="quiet"
                size="tiny"
                lead={<Avatar size={20} agent={agent} busy={steps.at(-1)?.state === 'working'} />}
                label={agentOf(agents, agent).name}
                pressed={agent === screen.agent}
                onPress={() => pick(agent)}
              />
            ))}
          </div>
        )}
        {picture ? (
          <Press className="browser-page" label={t('Enlarge the view')} title={t('Enlarge the view')} onPress={() => setLarge(true)}>
            {picture}
          </Press>
        ) : (
          <div className="browser-page">{loading ? <Spinner size="large" label={t('Loading…')} /> : t(browserText.closed)}</div>
        )}
        {lost ? <p role="status">{t(browserText.lost)}</p> : (
          <div className="browser-address">
            <strong>{screen.title || name}</strong>
            <small title={screen.url}>{screen.url}</small>
          </div>
        )}
        {notice && <p role="status">{notice}</p>}
        {resume}
        {!inline && <Steps steps={screen.steps} />}
        {large && picture && (
          <Sheet wide title={screen.title || t('Browser')} onClose={() => setLarge(false)}>
            <div className="browser-large">
              {control ? <img src={image} alt={name} draggable={false} style={{ cursor: 'crosshair' }} onClick={event => {
                const box = event.currentTarget.getBoundingClientRect()
                void control({ x: (event.clientX - box.left) / box.width, y: (event.clientY - box.top) / box.height })
              }} /> : picture}
              {notice && <p role="status">{notice}</p>}
              {resume}
            </div>
          </Sheet>
        )}
      </>}
    </section>
  )
}

const marks = { done: 'check', failed: 'warning' } as const

/** The newest on top. */
function Steps({ steps }: { steps: BrowserStep[] }) {
  return (
    <ol className="browser-steps" aria-label={t('Latest steps')}>
      {steps.toReversed().map((step) => (
        <li key={step.id} data-state={step.state}>
          {step.state === 'working' ? <i className="browser-pulse" /> : <Icon name={marks[step.state]} size={14} />}
          <span>
            {stepText(step)}
            {step.detail && <small title={step.detail}>{step.detail}</small>}
          </span>
        </li>
      ))}
    </ol>
  )
}
