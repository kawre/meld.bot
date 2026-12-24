import { useEffect, useLayoutEffect, useRef, useState, type FormEvent } from 'react'
import { applyOp, leads, LIMITS } from '../../../core/flow.js'
import { fromServer, t, type Text } from '../../i18n'
import { agentOf, useAgents } from '../../lib/agents'
import { freeWay } from '../../lib/flow/geometry'
import type { Mirror } from '../../lib/mirror'
import type { FlowOp, FlowRun, FlowStep, StepKind, Workflow } from '../../types'
import { Button } from '../../ui/Button'
import { Field } from '../../ui/Field'
import { Icon } from '../../ui/Icon'
import { Press } from '../../ui/Press'
import { Round } from '../../ui/Round'
import { Row } from '../../ui/Row'
import { Avatar } from '../Agents'
import { Prose } from '../Thread'
import { kinds, runTexts } from './Step'

const questions: Record<StepKind, Text> = {
  start: 'What you give at the beginning',
  agent: 'What to do',
  script: 'Command to run',
  check: 'A question with the answer yes or no',
  ask: 'What to ask you',
  end: 'How to show the result (optional)',
}
const GAP = 12
/** The tools at the bottom of the board stay free. */
const TOOLS = 72

type Props = {
  /** Where the step is on the screen. */
  anchor: { x: number; y: number; width: number }
  mirror: Mirror
  workflow: Workflow
  step: FlowStep
  run?: FlowRun
  problems: string[]
  onChange(ops: FlowOp[], key?: string): boolean
  onConnect(to: string): void
  onRemove(): void
  onNotice(text: string): void
  onClose(): void
}

/** The chosen step: its few fields, or during a run what it said or asks about. */
export function StepPanel(props: Props) {
  const { anchor, step, run, onClose } = props
  const box = useRef<HTMLDivElement>(null)
  const own = run?.steps[step.id]
  const said = own && own.state !== 'waiting'
  const [editing, setEditing] = useState(!said)
  // Beside the step, wherever there is space.
  useLayoutEffect(() => {
    const { style, offsetWidth: width, offsetHeight: height, parentElement } = box.current!
    const { clientWidth: wide, clientHeight: tall } = parentElement!
    const right = anchor.x + anchor.width + GAP
    const left = right + width + GAP <= wide ? right : anchor.x - width - GAP
    style.left = `${Math.max(GAP, Math.min(left, wide - width - GAP))}px`
    style.top = `${Math.max(64, Math.min(anchor.y, tall - height - TOOLS))}px`
  })
  useEffect(() => {
    if (own?.state === 'asking') setEditing(false)
  }, [own?.state])
  return (
    <div
      ref={box}
      className="flow-panel"
      role="group"
      aria-label={step.title}
      onKeyDown={(event) => {
        if (event.key !== 'Escape') return
        event.stopPropagation()
        // A field saves what is in it when it loses focus.
        ;(document.activeElement as HTMLElement | null)?.blur()
        onClose()
      }}
    >
      <header>
        <Icon name={kinds[step.kind].icon} size={15} />
        <h2>{said && !editing ? step.title : t(kinds[step.kind].name)}</h2>
        {said && !editing && <small data-state={own.state}>{t(runTexts[own.state])}</small>}
        <Round size="small" icon="close" label={t('Close')} onPress={onClose} />
      </header>
      {said && !editing ? <Outcome {...props} run={run!} onEdit={() => setEditing(true)} /> : <Fields {...props} />}
    </div>
  )
}

function Outcome({ mirror, step, run, onNotice, onEdit, onClose }: Props & { run: FlowRun; onEdit(): void }) {
  const { state, text, error, note, answer } = run.steps[step.id]
  const reply = useRef<HTMLTextAreaElement>(null)
  function send(event: FormEvent) {
    event.preventDefault()
    const value = reply.current!.value.trim()
    if (value) mirror.answerStep(run.id, step.id, value).then(onClose, (problem: Error) => onNotice(fromServer(problem.message)))
  }
  if (state === 'asking') {
    return (
      <form className="flow-panel-body" onSubmit={send}>
        <div className="from-bot"><Prose text={text || step.text} /></div>
        <Field multiline autoFocus ref={reply} rows={2} label={t('Your answer')} placeholder={t('Your answer')} maxLength={LIMITS.input} onKeyDown={(event) => {
          if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) send(event)
        }} />
        <Button submit size="small" label={t('Answer')} />
      </form>
    )
  }
  return (
    <div className="flow-panel-body">
      <div className="flow-said" tabIndex={0}>
        {answer && <p><strong>{answer === 'yes' ? t('Yes') : t('No')}</strong></p>}
        {text && <div className="from-bot"><Prose text={text} /></div>}
        {error && <p className={state === 'failed' ? 'error' : undefined}>{fromServer(error)}</p>}
        {note?.split('\n').map((line) => <p key={line}><small>{fromServer(line)}</small></p>)}
        {!answer && !text && !error && (
          <p><small>{state === 'working' ? t('What it says will show here.') : state === 'skipped' ? t('The work went another way.') : t('Nothing to show.')}</small></p>
        )}
      </div>
      {run.state !== 'working' && <Button kind="soft" size="tiny" icon="edit" label={t('Change the step')} onPress={onEdit} />}
    </div>
  )
}

function Fields({ workflow, step, problems, onChange, onConnect, onRemove }: Props) {
  const agents = useAgents()
  const { id, kind, title, text } = step
  const [connecting, setConnecting] = useState(false)
  const works = kind === 'agent' || kind === 'check'
  const change = (change: Partial<Pick<FlowStep, 'title' | 'text' | 'agent' | 'kind'>>) => onChange([{ op: 'change', id, change }])
  const next = workflow.links.filter(({ from }) => from === id)
  const free = freeWay(workflow, step)
  const titleOf = (one: string) => workflow.steps.find((step) => step.id === one)?.title ?? ''
  const reachable = workflow.steps.filter((one) => one.id !== id && one.kind !== 'start' && !next.some(({ to }) => to === one.id) && !leads(workflow.links, one.id, id))
  const fits = (kind: StepKind) => {
    try {
      return Boolean(applyOp(workflow, { op: 'change', id, change: { kind } }))
    } catch {
      return false
    }
  }
  return (
    <div className="flow-panel-body">
      {problems.map((problem) => <p key={problem} className="flow-problem"><Icon name="warning" size={14} />{fromServer(problem)}</p>)}
      {kind !== 'start' && (
        <Saved label={t('Title')} value={title} most={LIMITS.title} needed onSave={(title) => change({ title })} />
      )}
      {kind !== 'start' && kind !== 'end' && (
        <div className="flow-kinds" role="group" aria-label={t('Kind of step')}>
          {(['agent', 'script', 'check', 'ask'] as const).map((one) => (
            <Button key={one} kind="quiet" size="tiny" label={t(one === 'ask' ? 'Question' : kinds[one].name)} about={t(kinds[one].name)} pressed={kind === one} disabled={!fits(one)} onPress={() => kind !== one && change({ kind: one })} />
          ))}
        </div>
      )}
      {works && (
        <div className="flow-crew" role="group" aria-label={t('Who does it')}>
          {Object.entries(agents).map(([one, { name }]) => (
            <Press key={one} label={name} title={name} pressed={step.agent === one} onPress={() => step.agent !== one && change({ agent: one })}><Avatar agent={one} size={26} glance="off" /></Press>
          ))}
          <span>{agentOf(agents, step.agent).name}</span>
        </div>
      )}
      <Saved label={t(questions[kind])} value={text} most={LIMITS.text} long code={kind === 'script'} onSave={(text) => change({ text })} />
      {(next.length > 0 || (free && reachable.length > 0)) && (
        <ul className="flow-next" aria-label={t('What comes next')}>
          {next.map(({ to, when }) => (
            <li key={`${to} ${when}`}>
              <Icon name="forward" size={14} />
              {when && <small>{when === 'yes' ? t('Yes') : t('No')}</small>}
              <span>{titleOf(to)}</span>
              <Round size="tiny" icon="close" label={t('Remove the link to {name}', { name: titleOf(to) })} onPress={() => onChange([{ op: 'unlink', from: id, to, ...(when && { when }) }])} />
            </li>
          ))}
          {free && reachable.length > 0 && (
            <li>
              <Button kind="quiet" size="tiny" icon="add" label={free.when ? (free.when === 'yes' ? t('Connect: yes') : t('Connect: no')) : t('Connect')} aria-expanded={connecting} onPress={() => setConnecting(!connecting)} />
            </li>
          )}
        </ul>
      )}
      {connecting && free && (
        <div className="flow-reach">
          {reachable.map((one) => <Row key={one.id} size="small" icon={kinds[one.kind].icon} title={one.title} onPress={() => {
            setConnecting(false)
            onConnect(one.id)
          }} />)}
        </div>
      )}
      {kind !== 'start' && <Button kind="quiet" size="tiny" danger icon="remove" label={t('Remove the step')} onPress={onRemove} />}
    </div>
  )
}

/** A field that saves when the user leaves it. Until something is typed, it follows what agents change. */
function Saved({ label, value, most, long, code, needed, onSave }: { label: string; value: string; most: number; long?: boolean; code?: boolean; needed?: boolean; onSave(value: string): void }) {
  const [draft, setDraft] = useState<string | null>(null)
  const latest = useRef({ draft, value, onSave })
  useEffect(() => {
    latest.current = { draft, value, onSave }
  })
  function save() {
    const { draft, value, onSave } = latest.current
    if (draft === null) return
    latest.current.draft = null
    setDraft(null)
    const next = draft.trim()
    if (next !== value && (next || !needed)) onSave(next)
  }
  // The panel may close before the field loses focus.
  useEffect(() => save, [])
  const common = { label, above: true, value: draft ?? value, maxLength: most, onBlur: save, ...(code && { className: 'command', spellCheck: false }) }
  return long ? (
    <Field {...common} multiline rows={3} onChange={({ target }) => setDraft(target.value)} />
  ) : (
    <Field {...common} size="small" onChange={({ target }) => setDraft(target.value)} onKeyDown={({ key, currentTarget }) => key === 'Enter' && currentTarget.blur()} />
  )
}
