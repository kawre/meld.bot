import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react'
import { t } from '../i18n'
import { activityOf, describeAction, elapsed } from '../lib/activity'
import { type AgentId, agentOf, useAgents } from '../lib/agents'
import { useStored } from '../lib/useStored'
import type { Action, Turn } from '../types'
import { Button } from '../ui/Button'
import { Icon } from '../ui/Icon'
import { Press } from '../ui/Press'
import { Avatar } from './Agents'

type Props = {
  turn: Turn
  /** The agent of this chat. */
  agent: AgentId
  /** Shows the agents' browser; missing when they have none to watch. */
  onBrowser?(): void
}

/** At this many agents at once the rest is only counted. */
const MAX_NOW = 4
/** A time shows only for what takes a while. */
const LONG = 3000

/** What the agents are doing now, right above the message field, and on request everything they did in this reply. */
export function Activity({ turn, agent, onBrowser }: Props) {
  const agents = useAgents()
  const [open, setOpen] = useStored('meldbot.activity', false)
  const log = useRef<HTMLOListElement>(null)
  const { now, past, writing } = activityOf(turn)
  const time = useClock(now.length > 0)
  const nameOf = (id?: AgentId) => agentOf(agents, id).name
  /** Faces matter only when somebody else is working too. */
  const crowd = turn.actions?.some((action) => action.agent !== agent)

  // The newest is at the bottom, next to what is happening now.
  useLayoutEffect(() => {
    if (open && log.current) log.current.scrollTop = log.current.scrollHeight
  }, [open, past.length])

  if (!turn.actions?.length) return null

  function line(action: Action) {
    const { icon, text } = describeAction(action, nameOf)
    const { id, kind, detail, state, at } = action
    const current = state === 'working'
    const content = (
      <>
        {crowd && <Avatar agent={action.agent} size={20} />}
        <Icon name={state === 'failed' ? 'warning' : icon} size={14} />
        <span className="activity-text">
          {crowd && <strong>{nameOf(action.agent)}</strong>}
          <span>{text}</span>
          {detail && <small data-code={kind === 'command'} title={detail}>{detail}</small>}
        </span>
        {current && time - at > LONG && <time>{elapsed(at, time)}</time>}
      </>
    )
    return (
      <li key={id} data-state={state} style={{ '--agent': agentOf(agents, action.agent).color } as CSSProperties}>
        {kind === 'browser' && onBrowser ? <Press title={t('Watch the browser')} onPress={onBrowser}>{content}</Press> : <div>{content}</div>}
      </li>
    )
  }

  return (
    <section className="activity" aria-label={t('What agents are doing')}>
      {open && past.length > 0 && <ol className="activity-log" ref={log} tabIndex={0} aria-label={t('Finished steps')}>{past.map(line)}</ol>}
      <div className="activity-now">
        <ul>
          {now.slice(0, MAX_NOW).map(line)}
          {now.length > MAX_NOW && <li><div>{t('{count} more', { count: now.length - MAX_NOW })}</div></li>}
          {now.length === 0 && (
            <li data-state="working" style={{ '--agent': agentOf(agents, agent).color } as CSSProperties}>
              <div>
                <Icon name={writing ? 'edit' : 'think'} size={14} />
                <span className="activity-text"><span>{writing ? t('Writing the reply') : t('Thinking')}</span></span>
              </div>
            </li>
          )}
        </ul>
        {past.length > 0 && (
          <Button
            kind="quiet"
            size="tiny"
            label={t('Steps: {count}', { count: past.length })}
            about={open ? t('Hide finished steps') : t('Show finished steps')}
            aria-expanded={open}
            trail={<Icon name={open ? 'chevronDown' : 'chevronUp'} size={14} />}
            onPress={() => setOpen(!open)}
          />
        )}
      </div>
    </section>
  )
}

/** The current time, moving only while something is being waited for. */
function useClock(running: boolean) {
  const [time, setTime] = useState(Date.now)
  useEffect(() => {
    if (!running) return
    setTime(Date.now())
    const timer = setInterval(() => setTime(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [running])
  return time
}
