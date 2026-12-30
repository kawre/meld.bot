import { useEffect, useLayoutEffect, useRef, useState, type FormEvent } from 'react'
import { LIMITS, usesModel } from '../../../core/flow.js'
import { fromServer, t } from '../../i18n'
import { LEAD, useAgent } from '../../lib/agents'
import type { Mirror } from '../../lib/mirror'
import type { Account } from '../../lib/useAccounts'
import type { FlowRun, FlowStep, Status, Workflow } from '../../types'
import { Button } from '../../ui/Button'
import { Field } from '../../ui/Field'
import { Icon } from '../../ui/Icon'
import { Round } from '../../ui/Round'
import { Avatar } from '../Agents'
import { Technical } from '../Technical'
import { Prose } from '../Thread'
import { lasted } from '../../lib/flow/time'
import { plainProblem } from '../../lib/technical'
import { kinds, runTexts } from './Step'
import { StepModel } from './StepModel'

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
  status: Status | null
  accounts: Account[]
  onCode(): void
  onNotice(text: string): void
  onClose(): void
}

/** The chosen step: what it does, or during a run what it said or asks about. */
export function StepPanel(props: Props) {
  const { anchor, step, run, onClose } = props
  const box = useRef<HTMLDivElement>(null)
  const own = run?.steps[step.id]
  const said = own && own.state !== 'waiting'
  const [about, setAbout] = useState(!said)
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
    if (own?.state === 'asking') setAbout(false)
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
        onClose()
      }}
    >
      <header>
        <Icon name={kinds[step.kind].icon} size={15} />
        <h2>{step.title}</h2>
        {said && !about && <small data-state={own.state}>{t(runTexts[own.state])}</small>}
        <Round size="small" icon="close" label={t('Close')} onPress={onClose} />
      </header>
      {said && !about ? <Outcome {...props} run={run!} onAbout={() => setAbout(true)} /> : <Details {...props} />}
    </div>
  )
}

function Outcome({ mirror, step, run, onNotice, onAbout, onClose }: Props & { run: FlowRun; onAbout(): void }) {
  const { state, text, error, note, answer, tries, json, log, startedAt, endedAt } = run.steps[step.id]
  const problem = error ? plainProblem(error) : undefined
  const printed = step.kind === 'script' && log
  const reply = useRef<HTMLTextAreaElement>(null)
  function send(event: FormEvent) {
    event.preventDefault()
    const value = reply.current!.value.trim()
    if (value) mirror.answerStep(run.id, step.id, value).then(onClose, (problem: Error) => onNotice(fromServer(problem.message)))
  }
  if (state === 'asking') {
    return (
      <form className="flow-panel-body" onSubmit={send}>
        <div className="flow-panel-content">
          <div className="from-bot"><Prose text={text || step.text} /></div>
          <Field multiline autoFocus ref={reply} rows={2} label={t('Your answer')} placeholder={t('Your answer')} maxLength={LIMITS.input} onKeyDown={(event) => {
            if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) send(event)
          }} />
        </div>
        <Button submit size="small" label={t('Answer')} />
      </form>
    )
  }
  return (
    <div className="flow-panel-body">
      <div className="flow-said flow-panel-content" tabIndex={0}>
        {answer && <p><strong>{answer === 'yes' ? t('Yes') : t('No')}</strong></p>}
        {text && (json ? <p><small>{t('This step returned data.')}</small></p> : <div className="from-bot"><Prose text={text} /></div>)}
        {(tries || (startedAt && endedAt)) && <p><small>{[tries && t('Try {count}', { count: tries }), startedAt && endedAt && t('Took {time}', { time: lasted(endedAt - startedAt) })].filter(Boolean).join(' · ')}</small></p>}
        {problem && <p className={state === 'failed' ? 'error' : undefined}>{problem.text}</p>}
        {note?.split('\n').map((line) => <p key={line}><small>{fromServer(line)}</small></p>)}
        {!answer && !text && !error && (
          <p><small>{state === 'working' ? t('What it says will show here.') : state === 'skipped' ? t('The work went another way.') : t('Nothing to show.')}</small></p>
        )}
        {(problem?.technical || (text && json) || printed) && (
          <Technical>
            {problem?.technical && <pre className="command" tabIndex={0}>{problem.technical}</pre>}
            {text && json && <pre className="command" tabIndex={0}>{JSON.stringify(JSON.parse(text), null, 2)}</pre>}
            {printed && <><small>{t('What it printed')}</small><pre className="command" tabIndex={0}>{printed}</pre></>}
          </Technical>
        )}
      </div>
      <Button kind="soft" size="tiny" label={t('What it does')} onPress={onAbout} />
    </div>
  )
}

function Details({ mirror, workflow, step, problems, status, accounts, onCode, onNotice }: Props) {
  const { name } = useAgent(LEAD)
  const { id, kind, text } = step
  const works = usesModel(step)
  const { retries } = workflow.code[id] ?? {}
  return (
    <div className="flow-panel-body">
      <div className="flow-panel-content">
        {problems.map((problem) => <p key={problem} className="flow-problem"><Icon name="warning" size={14} />{fromServer(problem)}</p>)}
        {works && <div className="flow-crew"><Avatar agent={LEAD} size={26} glance="off" /><span>{name}</span></div>}
        {text && <div className={kind === 'script' ? 'flow-said command' : 'flow-said'} tabIndex={0}>{text}</div>}
        {!text && <p><small>{kind === 'end' ? t('Shows what came out') : t('What you give at the beginning')}</small></p>}
        {retries ? <p><small>{t('Tries again when it fails, up to {count} times', { count: retries })}</small></p> : null}
      </div>
      {works && status?.stepModels && (
        <StepModel status={status} accounts={accounts} job={step.job} onJob={(job) => {
          mirror.editWorkflow(workflow.id, [{ op: 'assign', id, job }]).catch((error: Error) => onNotice(fromServer(error.message)))
        }} />
      )}
      <Button kind="soft" size="tiny" icon="command" label={t('Show in the code')} onPress={onCode} />
    </div>
  )
}
