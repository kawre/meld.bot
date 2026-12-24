import { locale, t, type Text } from '../i18n/index.ts'
import type { AppUse, TokenUse } from '../types.ts'
import { plainAction } from './technical.ts'

/** One line of what agents did with a token or an app. `end` says how it ended when that is not obvious. */
export type Used = { title: string; end?: string; note: string }

const outcomes: Partial<Record<AppUse['outcome'], Text>> = { failed: 'failed', refused: 'refused', running: 'not known whether it worked' }
const timeOf = (at: number) => new Date(at).toLocaleString(locale(), { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
const line = (parts: (string | false | undefined)[]) => parts.filter(Boolean).join(' · ')

export const describeTokenUse = ({ at, agent, asker, token, kind, host, allowed }: TokenUse, nameOf: (id: string) => string): Used => ({
  title: line([nameOf(agent), token]),
  end: allowed ? undefined : t('refused'),
  note: line([kind === 'reveal' ? t('read its text') : host, asker && t('asked by {name}', { name: nameOf(asker) }), timeOf(at)]),
})

export function describeAppUse({ at, agent, asker, app, action, kind, outcome }: AppUse, nameOf: (id: string) => string): Used {
  const end = outcomes[outcome]
  return {
    title: line([nameOf(agent), app]),
    end: end && t(end),
    note: line([plainAction(app, action), kind && t(kind === 'read' ? 'only reading' : 'a change'), asker && t('asked by {name}', { name: nameOf(asker) }), timeOf(at)]),
  }
}

/** Names of the agents who may use something. */
export const namesOf = (ids: string[], agents: Record<string, { name: string }>) =>
  ids.filter((id) => agents[id]).map((id) => agents[id].name).join(', ') || t('No agent')
