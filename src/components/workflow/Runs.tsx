import { useRef, useState } from 'react'
import { LIMITS } from '../../../core/flow.js'
import { fromServer, locale, t } from '../../i18n'
import { useDismiss } from '../../lib/useDismiss'
import type { FlowRun, Workflow } from '../../types'
import { Button } from '../../ui/Button'
import { Field } from '../../ui/Field'
import { Icon } from '../../ui/Icon'
import { Round } from '../../ui/Round'
import { Row } from '../../ui/Row'
import { Spinner } from '../../ui/Spinner'

export const outcomes = { working: 'Working', done: 'Done', failed: 'Did not work', stopped: 'Stopped' } as const
export const inLine = ({ state, steps }: FlowRun) => state === 'working' && !Object.values(steps).some(({ state }) => state === 'working' || state === 'asking')
const signs = { working: 'clock', done: 'check', failed: 'warning', stopped: 'cancelled' } as const

export const whenOf = (time: number) => {
  const date = new Date(time)
  const today = date.toDateString() === new Date().toDateString()
  return date.toLocaleString(locale(), today ? { hour: '2-digit', minute: '2-digit' } : { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
}

type RunProps = {
  workflow: Workflow
  /** The latest runs, oldest first. */
  runs: FlowRun[]
  problems: { step?: string; text: string }[]
  onRun(input: string): void
  onStop(id: string): void
  onShow(run: FlowRun): void
  onStep(id: string): void
}

/** The button that starts a run. First it asks what to work on, or says what is missing. */
export function RunButton({ workflow, runs, problems, onRun, onStop, onShow, onStep }: RunProps) {
  const [open, setOpen] = useState(false)
  const area = useRef<HTMLDivElement>(null)
  const input = useRef<HTMLTextAreaElement>(null)
  useDismiss(open, area, () => setOpen(false))
  const current = runs.findLast(({ state }) => state === 'working')
  if (current) return <Button kind="raised" size="small" icon="stop" label={t('Stop')} about={t('Stop the workflow')} onPress={() => onStop(current.id)} />

  const { steps } = workflow
  const wanted = steps.find(({ kind }) => kind === 'start')?.text
  const past = runs.toReversed()
  function begin() {
    setOpen(false)
    onRun(input.current?.value.trim() ?? '')
  }
  return (
    <div className="menu-area" ref={area}>
      <Button size="small" icon="run" label={t('Run')} aria-expanded={open} aria-haspopup="dialog" onPress={() => setOpen(!open)} />
      {open && (
        <div className="ui-menu flow-run" role="dialog" aria-label={t('Run the workflow')}>
          {problems.length > 0 ? (
            <>
              <p>{t('Before it can run:')}</p>
              {problems.map(({ step, text }, at) => step ? (
                <Row key={at} icon="warning" title={steps.find(({ id }) => id === step)?.title} note={fromServer(text)} onPress={() => {
                  setOpen(false)
                  onStep(step)
                }} />
              ) : <p key={at} className="flow-problem"><Icon name="warning" size={14} />{fromServer(text)}</p>)}
            </>
          ) : (
            <form onSubmit={(event) => {
              event.preventDefault()
              begin()
            }}>
              <Field above multiline autoFocus ref={input} rows={3} maxLength={LIMITS.input} label={wanted || t('What to work on (optional)')} onKeyDown={(event) => {
                if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing) return
                event.preventDefault()
                begin()
              }} />
              <Button submit size="small" icon="run" label={t('Run')} />
            </form>
          )}
          {past.length > 0 && (
            <>
              <hr />
              <p>{t('Last runs')}</p>
              {past.map((run) => (
                <Row key={run.id} size="small" icon={signs[run.state]} title={whenOf(run.startedAt)} trail={<small>{t(outcomes[run.state])}</small>} onPress={() => {
                  setOpen(false)
                  onShow(run)
                }} />
              ))}
            </>
          )}
        </div>
      )}
    </div>
  )
}

/** How the shown run is going. */
export function RunState({ workflow, run, onAsk, onResult, onRetry, onClose }: { workflow: Workflow; run: FlowRun; onAsk(step: string): void; onResult(): void; onRetry(): void; onClose(): void }) {
  const states = Object.values(run.steps)
  const over = states.filter(({ state }) => state === 'done' || state === 'skipped' || state === 'failed').length
  const asking = run.state === 'working' ? workflow.steps.find(({ id }) => run.steps[id]?.state === 'asking') : undefined
  const waits = inLine(run)
  return (
    <div className="flow-state" data-state={run.state} role="status">
      {run.state === 'working' ? (asking ? <Icon name="question" size={15} /> : waits ? <Icon name="clock" size={15} /> : <Spinner />) : <Icon name={signs[run.state]} size={15} bold />}
      <span>{asking ? t('Waits for you') : waits ? t('Waits in line') : t(outcomes[run.state])}</span>
      {run.state === 'working' && <small>{t('{count} of {all}', { count: over, all: states.length })}</small>}
      {asking && <Button size="tiny" label={t('Answer')} onPress={() => onAsk(asking.id)} />}
      {(run.state === 'failed' || run.state === 'stopped') && <Button size="tiny" icon="retry" label={t('Continue')} about={t('Go on from the step that did not work')} onPress={onRetry} />}
      {run.result && run.state !== 'working' && <Button size="tiny" label={t('See the result')} onPress={onResult} />}
      {run.state !== 'working' && <Round size="small" icon="close" label={t('Close')} onPress={onClose} />}
    </div>
  )
}
