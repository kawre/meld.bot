import { t } from '../i18n'
import { backgroundOf } from '../lib/background'
import type { FlowRun, Turn, Workflow } from '../types'
import { Icon } from '../ui/Icon'
import { Press } from '../ui/Press'
import { Spinner } from '../ui/Spinner'

const MAX_SHOWN = 4

type Props = { workflows: Workflow[]; runs: FlowRun[]; turns: Record<string, Turn>; onOpen(workflow: string): void }

export function Background({ workflows, runs, turns, onOpen }: Props) {
  const tasks = backgroundOf(workflows, runs, turns)
  if (tasks.length === 0) return null
  return (
    <section className="background" aria-label={t('Running in the background')}>
      <ul>
        {tasks.slice(0, MAX_SHOWN).map(({ id, workflow, name, step, progress, asking }) => (
          <li key={id} data-asking={asking}>
            <Press onPress={() => onOpen(workflow)}>
              <span className="background-sign">{asking ? <Icon name="question" size={16} /> : <Spinner />}</span>
              <strong>{name}</strong>
              <span className="background-step">{step}</span>
              <small>{progress}</small>
              <Icon name="chevronRight" size={14} />
            </Press>
          </li>
        ))}
        {tasks.length > MAX_SHOWN && <li className="background-more">{t('{count} more', { count: tasks.length - MAX_SHOWN })}</li>}
      </ul>
    </section>
  )
}
