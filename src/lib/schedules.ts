import { fromServer, locale, t } from '../i18n/index.ts'
import type { Chat, FlowRun, Schedule } from '../types.ts'
import { mainOf, nameOf } from './threads.ts'

export type Timing = Pick<Schedule, 'on' | 'every' | 'hours' | 'time' | 'days' | 'zone' | 'input'>

const MONDAY = Date.UTC(2024, 0, 1, 12)
export const DAYS = [1, 2, 3, 4, 5, 6, 7]

export const newTiming = (): Timing => ({ on: true, every: 'day', time: '08:00', days: DAYS, zone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC', input: '' })
export const timingOf = ({ on, every, hours, time, days, zone, input }: Schedule): Timing => ({ on, every, hours, time, days, zone, input })

export const dayName = (day: number, weekday: 'short' | 'long') =>
  new Date(MONDAY + (day - 1) * 86_400_000).toLocaleDateString(locale(), { weekday, timeZone: 'UTC' })

export const toggleDay = (days: number[], day: number) => (days.includes(day) ? days.filter((one) => one !== day) : [...days, day])

const firstOf = (hours: number, time: string) => {
  const [hour, minute] = time.split(':')
  return `${String(Number(hour) % hours).padStart(2, '0')}:${minute}`
}

export function rhythm({ every, hours = 1, time, days }: Schedule) {
  const when = days.length === 7 ? '' : DAYS.filter((day) => days.includes(day)).map((day) => dayName(day, 'short')).join(', ')
  if (every === 'hour' && hours > 1) return [t('Every {hours} hours, from {time}', { hours, time: firstOf(hours, time) }), when].filter(Boolean).join(' · ')
  if (every === 'hour') return [t('Every hour, at minute {minute}', { minute: Number(time.split(':')[1]) }), when].filter(Boolean).join(' · ')
  return `${when || t('Every day')}, ${time}`
}

export const isByBot = (by?: string) => Boolean(by) && by !== 'user' && by !== 'editor'

export function managed(by?: string) {
  if (by === 'user') return t('Managed by you')
  return isByBot(by) ? t('Managed by {name}', { name: 'Meld Bot' }) : ''
}

export function placeOf(schedule: Schedule | undefined, chats: Chat[]) {
  if (!schedule?.chat) return t('The results show here, on the board.')
  const chat = chats.find(({ id }) => id === schedule.chat) ?? mainOf(chats)
  if (!chat || chat.main) return t('The results go to the main chat.')
  return t('The results go to the thread "{title}".', { title: nameOf(chat) })
}

export function progress({ steps }: FlowRun) {
  const states = Object.values(steps).map(({ state }) => state)
  if (states.includes('asking')) return t('Waits for you')
  return t('{count} of {all}', { count: states.filter((state) => ['done', 'skipped', 'failed'].includes(state)).length, all: states.length })
}

export function readClock(text: string) {
  const [, hour, minute] = /^\s*(\d{1,2})[:.](\d{2})\s*$/.exec(text) ?? []
  return hour ? `${hour.padStart(2, '0')}:${minute}` : text.trim()
}

export const clockAt = (time: number) => {
  const date = new Date(time)
  const today = date.toDateString() === new Date().toDateString()
  return date.toLocaleString(locale(), { ...(!today && { weekday: 'short', day: 'numeric', month: 'short' }), hour: '2-digit', minute: '2-digit' })
}

export const nextRun = (schedule?: Schedule) => (schedule?.on && schedule.next ? t('Next run: {when}', { when: clockAt(schedule.next) }) : '')

export function trouble(schedule?: Schedule) {
  const last = schedule?.last
  if (last?.state === 'missed') return t('Skipped on {when}, because Meldbot was not running.', { when: clockAt(last.at) })
  if (last?.state === 'failed') return `${t('Did not start on {when}.', { when: clockAt(last.at) })} ${fromServer(last.error ?? '')}`
  return ''
}

export const inLine = ({ state, steps }: FlowRun) => state === 'working' && !Object.values(steps).some(({ state }) => state === 'working' || state === 'asking')
