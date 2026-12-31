import { chatOf } from '../../core/flow.js'
import { fromServer, locale, t } from '../i18n/index.ts'
import type { Ask, Change, Chat, FlowJob, Workflow } from '../types.ts'

const say = (value: string | boolean) => (typeof value === 'boolean' ? t(value ? 'On' : 'Off') : value || t('(empty)'))

/** One changed thing, ready to be shown. `long` ones need a place of their own for the old and the new text. */
export type Shown = { label: string; value?: string; before?: string; after?: string; long: boolean }

const covers = ({ run, workflow }: FlowJob, ask: Ask) => (run ? run === ask.run : !ask.run && ask.chat === chatOf(workflow))

export const asksOf = (asks: Ask[], jobs: FlowJob[], chat?: string | null) =>
  asks.filter((ask) => !ask.chat || ask.chat === chat || jobs.some((job) => job.chat === chat && covers(job, ask)))

export const flowAsks = (asks: Ask[], workflows: Workflow[]) =>
  asks.filter((ask) => !ask.chat || workflows.some(({ chat }) => chat === ask.chat))

export const unledAsks = (asks: Ask[], jobs: FlowJob[], workflows: Workflow[]) =>
  flowAsks(asks, workflows).filter((ask) => !jobs.some((job) => covers(job, ask)))

export function waitingElsewhere(asks: Ask[], here: Ask[], chats: Chat[], workflows: Workflow[]): { chat?: Chat; workflow?: Workflow } | undefined {
  for (const ask of asks) {
    if (here.includes(ask)) continue
    const chat = chats.find(({ id }) => id === ask.chat)
    if (chat) return { chat }
    const workflow = workflows.find((one) => one.chat === ask.chat)
    if (workflow) return { workflow }
  }
}

/** The request picked by the user, or the one that took its place after an answer. */
export function shownAsk(asks: Ask[], picked?: { id: string; index: number }) {
  if (!picked) return 0
  const found = asks.findIndex(({ id }) => id === picked.id)
  return found < 0 ? Math.max(0, Math.min(picked.index, asks.length - 1)) : found
}

/** What a request would change, in the language of the device. */
export const changesOf = ({ changes = [] }: Ask): Shown[] =>
  changes.map(({ label, value, before, after }: Change) => {
    const texts = {
      ...(value !== undefined && { value }),
      ...(before !== undefined && { before: say(before) }),
      ...(after !== undefined && { after: say(after) }),
    }
    return { label: fromServer(label), ...texts, long: Object.values(texts).some((text) => text.length > 60 || text.includes('\n')) }
  })

export const deadlineOf = ({ until }: Pick<Ask, 'until'>) =>
  until ? t('Nobody may be watching this work, so without an answer by {hour} it counts as a no.', { hour: new Date(until).toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit' }) }) : undefined

export const askTitle = ({ secret, password }: Pick<Ask, 'secret' | 'password'>) => t(password ? 'Password request' : secret ? 'Token request' : 'Permission request')
export const cautionOf = ({ secret, password }: Pick<Ask, 'secret' | 'password'>) =>
  t(password ? 'Enter it only if you expected this.' : secret ? 'Enter it only if you expected this and trust these addresses.' : 'Agree only if you asked for this.')
export const unsafeOf = ({ secret, password }: Pick<Ask, 'secret' | 'password'>) =>
  t(password ? 'This network is not encrypted, so enter the password in the app on your computer.' : secret ? 'This network is not encrypted, so enter the token in the app on your computer.' : 'This network is not encrypted, so allow it in the app on your computer.')

/** The whole request as plain text, for a system dialog. */
export function writeAsk(ask: Ask) {
  if (!ask.changes) return [ask.detail, deadlineOf(ask)].filter(Boolean).join('\n\n')
  const lines = changesOf(ask).map(({ label, value, before, after }) =>
    [
      value === undefined ? label : `${label}: ${value}`,
      before !== undefined && `${t('Before')}: ${before}`,
      after !== undefined && `${t('After')}: ${after}`,
    ].filter(Boolean).join('\n'))
  return [...lines, ask.note && fromServer(ask.note), deadlineOf(ask), cautionOf(ask)].filter(Boolean).join('\n\n')
}
