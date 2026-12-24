import { memo, type CSSProperties, type KeyboardEvent, type PointerEvent } from 'react'
import { t } from '../../i18n'
import { useAgent } from '../../lib/agents'
import type { FlowStep, StepKind, StepRun } from '../../types'
import { Icon } from '../../ui/Icon'
import { Press } from '../../ui/Press'
import { Spinner } from '../../ui/Spinner'
import { Avatar } from '../Agents'

export const kinds = {
  start: { icon: 'run', name: 'Start' },
  agent: { icon: 'agent', name: 'Task' },
  script: { icon: 'command', name: 'Script' },
  check: { icon: 'branch', name: 'Check' },
  ask: { icon: 'question', name: 'Question to you' },
  end: { icon: 'end', name: 'Result' },
} as const satisfies Record<StepKind, unknown>

export const runTexts = { waiting: 'Waiting', working: 'Working', asking: 'Waits for you', done: 'Done', skipped: 'Skipped', failed: 'Did not work' } as const

type Props = {
  step: FlowStep
  x: number
  y: number
  /** What the cursor has typed so far, in place of the real texts. */
  title?: string
  text?: string
  run?: StepRun
  /** Something keeps this step from running. */
  problem?: string
  selected?: boolean
  held?: boolean
  leaving?: boolean
  /** A link being pulled would end here. */
  target?: boolean
  /** Titles of what comes next, for a screen reader. */
  next: string
  /** Links can start here. */
  ports: ('yes' | 'no' | 'on')[]
  onDown?(event: PointerEvent, id: string): void
  onPort?(event: PointerEvent, id: string, when?: 'yes' | 'no'): void
  onOpen?(id: string): void
  onKey?(event: KeyboardEvent, id: string): void
}

/** One step on the board. An agent's shows its look, a question to the user looks like the user's bubble. */
export const Step = memo(function Step({ step, x, y, title, text, run, problem, selected, held, leaving, target, next, ports, onDown, onPort, onOpen, onKey }: Props) {
  const { id, kind } = step
  const agent = useAgent(step.agent)
  const works = kind === 'agent' || kind === 'check'
  const typing = title !== undefined || text !== undefined
  const name = title ?? (kind === 'start' && step.title === 'Start' ? t('Start') : step.title)
  const about = text ?? (step.text || (kind === 'end' ? t('Shows what came out') : kind === 'start' ? t('What you give at the beginning') : ''))
  const state = run?.state
  return (
    <div
      className="step"
      data-step={id}
      data-kind={kind}
      data-run={state}
      data-working={state === 'working' || undefined}
      data-selected={selected || undefined}
      data-held={held || undefined}
      data-leaving={leaving || undefined}
      data-target={target || undefined}
      style={{ transform: `translate(${x}px, ${y}px)`, '--agent-color': works ? agent.color : undefined } as CSSProperties}
      onPointerDown={onDown && ((event) => onDown(event, id))}
    >
      <Press
        className="step-card"
        label={[t(kinds[kind].name), step.title, works && agent.name, state && t(runTexts[state]), problem, next && t('Next: {names}', { names: next })].filter(Boolean).join('. ')}
        aria-describedby="step-keys"
        aria-expanded={selected}
        // The pointer selects by itself, because it may also drag.
        onPress={({ detail }) => detail === 0 && onOpen?.(id)}
        onKeyDown={onKey && ((event) => onKey(event, id))}
      >
        <span className="mark"><i /></span>
        <span className="step-face">
          {works ? <Avatar agent={step.agent} size={36} glance="off" /> : <Icon name={kinds[kind].icon} size={18} />}
          {kind === 'check' && <i className="step-sign"><Icon name="branch" size={10} bold /></i>}
        </span>
        <span className="step-text">
          <strong data-typing={title !== undefined || undefined}>{name}</strong>
          {about && <small data-typing={(typing && title === undefined) || undefined}>{about}</small>}
        </span>
      </Press>
      {state === 'working' && <span className="step-state"><Spinner /></span>}
      {(state === 'done' || state === 'failed' || state === 'asking') && (
        <span className="step-state" key={state}><Icon name={state === 'done' ? 'check' : state === 'failed' ? 'warning' : 'question'} size={13} bold /></span>
      )}
      {!state && problem && <span className="step-state" data-problem title={problem}><Icon name="warning" size={13} bold /></span>}
      {ports.map((when) => (
        <span key={when} className="port" data-when={when} aria-hidden="true" onPointerDown={onPort && ((event) => onPort(event, id, when === 'on' ? undefined : when))}>
          {when !== 'on' && <small>{when === 'yes' ? t('Yes') : t('No')}</small>}
        </span>
      ))}
    </div>
  )
})
