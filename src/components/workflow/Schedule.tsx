import { useRef, useState } from 'react'
import { LIMITS } from '../../../core/flow.js'
import { HOURS } from '../../../core/schedule.js'
import { fromServer, t } from '../../i18n'
import { dayName, DAYS, newTiming, nextRun, type Timing, timingOf, toggleDay, trouble } from '../../lib/schedules'
import { useDismiss } from '../../lib/useDismiss'
import type { Schedule, Workflow } from '../../types'
import { Button } from '../../ui/Button'
import { Field } from '../../ui/Field'
import { Icon } from '../../ui/Icon'
import { Press } from '../../ui/Press'
import { Round } from '../../ui/Round'
import { Switch } from '../../ui/Switch'

type Props = {
  workflow: Workflow
  schedule?: Schedule
  place: string
  ready: boolean
  server?: string
  onSave(timing: Timing): Promise<unknown>
  onRemove(): Promise<unknown>
}

export function ScheduleButton(props: Props) {
  const [open, setOpen] = useState(false)
  const area = useRef<HTMLDivElement>(null)
  useDismiss(open, area, () => setOpen(false))
  const next = nextRun(props.schedule)
  return (
    <div className="menu-area flow-schedule-area" ref={area} data-on={Boolean(next)}>
      <Round kind="floating" size="large" icon="clock" label={next ? `${t('Schedule')}. ${next}` : t('Schedule')} aria-expanded={open} aria-haspopup="dialog" onPress={() => setOpen(!open)} />
      {open && (
        <div className="ui-menu flow-run flow-schedule" role="dialog" aria-label={t('Schedule')}>
          <Form {...props} onClose={() => setOpen(false)} />
        </div>
      )}
    </div>
  )
}

function Form({ workflow, schedule, place, ready, server, onSave, onRemove, onClose }: Props & { onClose(): void }) {
  const [timing, set] = useState<Timing>(() => (schedule ? timingOf(schedule) : newTiming()))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const { on, every, hours = 1, time, days, zone, input } = timing
  const change = (more: Partial<Timing>) => set({ ...timing, ...more })
  const [hour, minute] = time.split(':')
  const problem = trouble(schedule)
  const next = nextRun(schedule)
  async function attempt(work: () => Promise<unknown>) {
    setBusy(true)
    setError('')
    try {
      await work()
      onClose()
    } catch (reason) {
      setError(fromServer((reason as Error).message))
      setBusy(false)
    }
  }
  return (
    <form onSubmit={(event) => {
      event.preventDefault()
      void attempt(() => onSave(timing))
    }}>
      <div className="flow-schedule-fields">
        <Switch label={t('Run by itself')} note={next || undefined} checked={on} onChange={({ target }) => change({ on: target.checked })} />
        {problem && <p className="flow-problem"><Icon name="warning" size={14} />{problem}</p>}
        {!ready && <p className="flow-problem"><Icon name="warning" size={14} />{t('This workflow cannot run yet. The board shows what is missing.')}</p>}
        <div className="flow-views" role="group" aria-label={t('How often')}>
          <Button kind="quiet" size="tiny" label={t('Once a day')} pressed={every === 'day'} onPress={() => change({ every: 'day' })} />
          <Button kind="quiet" size="tiny" label={t('Every hour')} pressed={every === 'hour'} onPress={() => change({ every: 'hour' })} />
        </div>
        {every === 'hour' && (
          <div className="flow-days" role="group" aria-label={t('How many hours apart')}>
            {HOURS.map((count) => (
              <Press key={count} label={t('{hours} h', { hours: count })} pressed={hours === count} onPress={() => change({ hours: count })}>{t('{hours} h', { hours: count })}</Press>
            ))}
          </div>
        )}
        {every === 'day' || hours > 1
          ? <Field above required type="time" label={every === 'day' ? t('Time') : t('Time of one of the runs')} value={time} onChange={({ target }) => target.value && change({ time: target.value })} />
          : (
            <Field above required type="number" min={0} max={59} label={t('Minutes past the hour')} value={String(Number(minute))}
              onChange={({ target }) => change({ time: `${hour}:${String(Math.min(59, Math.max(0, Math.trunc(Number(target.value) || 0)))).padStart(2, '0')}` })} />
          )}
        <div className="flow-days" role="group" aria-label={t('Days')}>
          {DAYS.map((day) => (
            <Press key={day} label={dayName(day, 'long')} pressed={days.includes(day)} onPress={() => change({ days: toggleDay(days, day) })}>{dayName(day, 'short')}</Press>
          ))}
        </div>
        <Field above multiline rows={2} maxLength={LIMITS.input} label={workflow.steps.find(({ kind }) => kind === 'start')?.text || t('What to work on (optional)')} value={input} onChange={({ target }) => change({ input: target.value })} />
        <small className="flow-schedule-note">
          {`${place} `}
          {t('It runs on {server}, only while Meldbot is working there.', { server: server || t('the server') })}
          {zone !== newTiming().zone && ` ${t('Time zone: {zone}.', { zone })}`}
        </small>
        {error && <p className="error" role="alert">{error}</p>}
      </div>
      <div className="flow-schedule-actions">
        <Button submit size="small" label={t('Save')} busy={busy} disabled={days.length === 0} />
        {schedule && <Button kind="quiet" size="small" danger label={t('Remove the schedule')} disabled={busy} onPress={() => void attempt(onRemove)} />}
      </div>
    </form>
  )
}
