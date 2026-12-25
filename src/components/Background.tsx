import { t } from '../i18n'
import { backgroundOf } from '../lib/background'
import type { AdapterTask, FlowJob, FlowRun, Turn, Workflow } from '../types'
import { Icon } from '../ui/Icon'
import { Press } from '../ui/Press'
import { Spinner } from '../ui/Spinner'

const MAX_SHOWN = 4

type Props = { workflows: Workflow[]; runs: FlowRun[]; jobs: FlowJob[]; turns: Record<string, Turn>; tasks: AdapterTask[]; chat?: string; onOpen(workflow: string): void }

export function Background({ workflows, runs, jobs, turns, tasks, chat, onOpen }: Props) {
  const all = backgroundOf(workflows, runs, turns, tasks, chat, jobs)
  if (all.length === 0) return null
  return (
    <section className="background" aria-label={t('Running in the background')}>
      <ul>
        {all.slice(0, MAX_SHOWN).map(({ id, workflow, name, step, progress, asking, icon }) => {
          const about = (
            <>
              <span className="background-sign">{icon ? <Icon name={icon} size={16} /> : asking ? <Icon name="question" size={16} /> : <Spinner />}</span>
              <strong>{name}</strong>
              <span className="background-step">{step}</span>
              <small>{progress}</small>
            </>
          )
          return (
            <li key={id} data-asking={asking}>
              {workflow ? (
                <Press className="background-line" onPress={() => onOpen(workflow)}>
                  {about}
                  <Icon name="chevronRight" size={14} />
                </Press>
              ) : <div className="background-line">{about}</div>}
            </li>
          )
        })}
        {all.length > MAX_SHOWN && <li className="background-more">{t('{count} more', { count: all.length - MAX_SHOWN })}</li>}
      </ul>
    </section>
  )
}
