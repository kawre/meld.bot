import { useId } from 'react'
import { t } from '../i18n'
import { backgroundOf, summaryOf, toolsOf } from '../lib/background'
import { taskId } from '../lib/chatTasks'
import { useStored } from '../lib/useStored'
import type { AdapterTask, FlowJob, FlowRun, Turn, Workflow } from '../types'
import { Icon } from '../ui/Icon'
import { Press } from '../ui/Press'
import { Spinner } from '../ui/Spinner'
import { ToolIcon } from './AdapterIcon'

const MAX_SHOWN = 4

type Props = { workflows: Workflow[]; runs: FlowRun[]; jobs: FlowJob[]; turns: Record<string, Turn>; tasks: AdapterTask[]; chat?: string; onOpen(workflow: string): void; onTask(id: string): void }

export function Background({ workflows, runs, jobs, turns, tasks, chat, onOpen, onTask }: Props) {
  const [folded, setFolded] = useStored('meldbot.backgroundFolded', false)
  const list = useId()
  const all = backgroundOf(workflows, runs, turns, tasks, chat, jobs)
  if (all.length === 0) return null
  return (
    <section className="background" aria-label={t('Running in the background')}>
      <Press className="background-head" aria-expanded={!folded} aria-controls={list} onPress={() => setFolded(!folded)}>
        {folded && (
          <span className="background-tools">
            {toolsOf(all).map(({ id, workflow, kind, name }) => <ToolIcon key={id} workflow={workflow} kind={kind} label={name} />)}
          </span>
        )}
        {folded ? (
          <span className="background-summary">
            {summaryOf(all).map(({ state, icon, text }) => (
              <span key={state} data-state={state}>
                <span className="background-sign">{icon ? <Icon name={icon} size={14} /> : <Spinner />}</span>
                {text}
              </span>
            ))}
          </span>
        ) : <span className="background-title">{t('Running in the background')}</span>}
        <Icon name={folded ? 'chevronUp' : 'chevronDown'} size={14} />
      </Press>
      <ul id={list} hidden={folded}>
        {all.slice(0, MAX_SHOWN).map(({ id, workflow, number, name, step, progress, state, kind, icon }) => {
          const about = (
            <>
              <ToolIcon workflow={workflow} kind={kind} />
              <span className="background-about">
                <strong>{name}</strong>
                <span className="background-step">{step}</span>
              </span>
              <small>
                <span className="background-sign">{icon ? <Icon name={icon} size={14} /> : state === 'asking' ? <Icon name="question" size={14} /> : <Spinner />}</span>
                {progress}
              </small>
            </>
          )
          return (
            <li key={id} data-state={state}>
              {workflow || number ? (
                <Press className="background-line" onPress={() => (workflow ? onOpen(workflow) : number && onTask(taskId(number)))}>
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
