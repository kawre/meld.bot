import { fromServer, t } from '../i18n/index.ts'
import type { Ask, Change } from '../types.ts'

const say = (value: string | boolean) => (typeof value === 'boolean' ? t(value ? 'On' : 'Off') : value || t('(empty)'))

/** One changed thing, ready to be shown. `long` ones need a place of their own for the old and the new text. */
export type Shown = { label: string; value?: string; before?: string; after?: string; long: boolean }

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

/** The whole request as plain text, for a system dialog. */
export function writeAsk(ask: Ask) {
  if (!ask.changes) return ask.detail
  const lines = changesOf(ask).map(({ label, value, before, after }) =>
    [
      value === undefined ? label : `${label}: ${value}`,
      before !== undefined && `${t('Before')}: ${before}`,
      after !== undefined && `${t('After')}: ${after}`,
    ].filter(Boolean).join('\n'))
  return [...lines, ask.note && fromServer(ask.note), t('Agree only if you asked for this.')].filter(Boolean).join('\n\n')
}
