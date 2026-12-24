import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { t } from '../i18n'
import { activityOf, elapsed, type Line } from '../lib/activity'
import { type AgentId, agentOf, useAgents } from '../lib/agents'
import { useStored } from '../lib/useStored'
import type { Turn } from '../types'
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
  const nameOf = (id?: AgentId) => agentOf(agents, id).name
  const { now, past } = activityOf(turn, agent, nameOf)
  const time = useClock(now.some(({ at }) => at))
  /** Faces matter only when somebody else is working too. */
  const crowd = [...now, ...past].some((line) => line.agent !== agent)

  // The newest is at the bottom, next to what is happening now.
  useLayoutEffect(() => {
    if (open && log.current) log.current.scrollTop = log.current.scrollHeight
  }, [open, past.length])

  if (!turn.actions?.length && !turn.tasks?.length) return null

  function current({ id, agent, text, at, browser }: Line) {
    const content = (
      <>
        <Avatar agent={agent} size={24} busy glance="off" />
        <span className="activity-text">
          {crowd && <strong>{nameOf(agent)}</strong>}
          <span key={text} title={text}>{text}</span>
        </span>
        {at && time - at > LONG && <time>{elapsed(at, time)}</time>}
      </>
    )
    return <li key={id}>{browser && onBrowser ? <Press title={t('Watch the browser')} onPress={onBrowser}>{content}</Press> : <div>{content}</div>}</li>
  }

  const finished = ({ id, agent, text, detail, failed }: Line) => (
    <li key={id} data-failed={failed}>
      <div>
        <Icon name={failed ? 'warning' : 'check'} size={14} />
        <span className="activity-text">
          {crowd && <strong>{nameOf(agent)}</strong>}
          <span title={detail || text}>{text}{detail && `: ${detail}`}</span>
        </span>
      </div>
    </li>
  )

  return (
    <section className="activity" aria-label={t('What agents are doing')}>
      {open && past.length > 0 && <ol className="activity-log" ref={log} tabIndex={0} aria-label={t('Finished steps')}>{past.map(finished)}</ol>}
      <div className="activity-now">
        <ul>
          {now.slice(0, MAX_NOW).map(current)}
          {now.length > MAX_NOW && <li><div>{t('{count} more', { count: now.length - MAX_NOW })}</div></li>}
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
