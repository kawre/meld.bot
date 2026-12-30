import { useState, useSyncExternalStore } from 'react'
import { View } from 'react-native'
import { LIMITS } from '../../core/flow'
import { HOURS } from '../../core/schedule'
import { t } from '../../src/i18n'
import { dayName, DAYS, newTiming, nextRun, placeOf, readClock, type Timing, timingOf, toggleDay, trouble } from '../../src/lib/schedules'
import type { Schedule, Workflow } from '../../src/types'
import { useConversations } from './chats'
import { servers } from './connection'
import { Action, Group, Problem } from './Panel'
import { Button } from './ui/Button'
import { Field } from './ui/Field'
import { Label } from './ui/Label'
import { Switch } from './ui/Switch'

const line = { flexDirection: 'row', flexWrap: 'wrap', gap: 8 } as const

export function ScheduleEditor({ flow, schedule }: { flow: Workflow; schedule?: Schedule }) {
  const { mirror, server, online, chats } = useConversations()
  const place = useSyncExternalStore(servers.subscribe, () => servers.titleOf(server.id))
  const [draft, set] = useState<Timing>()
  const timing = draft ?? (schedule ? timingOf(schedule) : { ...newTiming(), on: false })
  const { on, every, hours = 1, time, days, zone, input } = timing
  const change = (more: Partial<Timing>) => set({ ...timing, ...more })
  const [hour, minute] = time.split(':')
  const next = nextRun(schedule)
  const whole = () => (/^\d{2}:\d{2}$/.test(readClock(time)) ? readClock(time) : '08:00')
  return <Group title={t('Schedule')}>
    <Switch label={t('Run by itself')} note={next || undefined} value={on} onChange={on => change({ on })} />
    <Problem message={trouble(schedule)} />
    {(on || schedule) && <>
      <View style={line}>
        <Choice label={t('Once a day')} on={every === 'day'} onPress={() => change({ every: 'day', time: readClock(time) })} />
        <Choice label={t('Every hour')} on={every === 'hour'} onPress={() => change({ every: 'hour', time: whole() })} />
      </View>
      {every === 'hour' && <View style={line}>
        {HOURS.map(count => <Choice key={count} label={t('{hours} h', { hours: count })} on={hours === count} onPress={() => change({ hours: count, time: whole() })} />)}
      </View>}
      {every === 'day' || hours > 1
        ? <Field above code keyboardType="numbers-and-punctuation" label={every === 'day' ? t('Time') : t('Time of one of the runs')} placeholder="08:00" maxLength={5} value={time} onChangeText={time => change({ time })} />
        : <Field above keyboardType="number-pad" label={t('Minutes past the hour')} maxLength={2} value={String(Number(minute))}
          onChangeText={text => change({ time: `${hour}:${String(Math.min(59, Number(text.replace(/\D/g, '')))).padStart(2, '0')}` })} />}
      <View style={line}>
        {DAYS.map(day => <Choice key={day} label={dayName(day, 'short')} about={dayName(day, 'long')} on={days.includes(day)} onPress={() => change({ days: toggleDay(days, day) })} />)}
      </View>
      <Field above multiline label={flow.steps.find(s => s.kind === 'start')?.text || t('What to work on (optional)')} value={input} onChangeText={input => change({ input })} maxLength={LIMITS.input} />
      <Label kind="footnote" muted>
        {`${placeOf(schedule, chats)} `}
        {t('It runs on {server}, only while Meldbot is working there.', { server: place || t('the server') })}
        {zone !== newTiming().zone && ` ${t('Time zone: {zone}.', { zone })}`}
      </Label>
      <Action label={t('Save')} disabled={!online || !draft || days.length === 0} work={async () => {
        await mirror.saveSchedule(flow.id, { ...timing, time: readClock(time) })
        set(undefined)
      }} />
      {schedule && <Action danger label={t('Remove the schedule')} disabled={!online} work={async () => {
        await mirror.removeSchedule(flow.id)
        set(undefined)
      }} />}
    </>}
  </Group>
}

function Choice({ label, about, on, onPress }: { label: string; about?: string; on: boolean; onPress(): void }) {
  return <Button size="small" kind={on ? 'strong' : 'raised'} label={label} about={about} selected={on} onPress={onPress} />
}
