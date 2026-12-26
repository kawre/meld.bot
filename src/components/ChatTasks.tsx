import { t } from '../i18n'
import type { ChatTask } from '../lib/chatTasks'
import { Button } from '../ui/Button'
import { Empty } from '../ui/Empty'
import { Icon } from '../ui/Icon'
import { Row } from '../ui/Row'
import { Spinner } from '../ui/Spinner'
import { AdapterIcon } from './AdapterIcon'

const Tile = ({ task: { workflow, kind = '' } }: { task: ChatTask }) =>
  workflow ? <i className="adapter-icon" aria-hidden><Icon name="workflow" size={18} /></i> : <AdapterIcon kind={kind} />

const noteOf = ({ workflow, progress, project, program }: ChatTask) => [progress, workflow ? t('Workflow') : project ?? program].filter(Boolean).join(' · ')

type ListProps = { tasks: ChatTask[]; focused?: string; onOpen(id: string): void }

export function ChatTasks({ tasks, focused, onOpen }: ListProps) {
  if (tasks.length === 0) return <Empty icon="tasks" text={t('Tasks and workflows from this chat will show here.')} />
  const groups = [
    { title: t('In progress'), list: tasks.filter(({ going }) => going) },
    { title: t('Earlier'), list: tasks.filter(({ going }) => !going) },
  ].filter(({ list }) => list.length > 0)
  return (
    <section className="chat-tasks" aria-label={t('Tasks')}>
      {groups.map(({ title, list }) => (
        <div key={title} role="group" aria-label={title}>
          <h2>{title}</h2>
          <ul>
            {list.map((task) => (
              <li key={task.id}>
                <Row
                  lead={<Tile task={task} />}
                  title={task.name}
                  note={noteOf(task)}
                  selected={task.id === focused}
                  aria-current={task.id === focused || undefined}
                  trail={<span className="chat-task-sign" data-state={task.state}>{task.icon ? <Icon name={task.icon} size={16} /> : <Spinner />}</span>}
                  onPress={() => onOpen(task.id)}
                />
              </li>
            ))}
          </ul>
        </div>
      ))}
      <p>{t('Choose one to see only its messages.')}</p>
    </section>
  )
}

type BarProps = { task: ChatTask; onWorkflow(workflow: string): void; onClose(): void }

export function TaskBar({ task, onWorkflow, onClose }: BarProps) {
  const { workflow, name, progress, program, project, model } = task
  return (
    <div className="column task-bar" role="region" aria-label={t('Only messages about this task')}>
      <div className="task-bar-card">
        <Tile task={task} />
        <div className="task-bar-text">
          <strong title={name}>{name}</strong>
          <small>{[progress, ...(workflow ? [t('Workflow')] : [project, model, program])].filter(Boolean).join(' · ')}</small>
        </div>
        <div className="task-bar-actions">
          {workflow && <Button kind="quiet" size="tiny" icon="openLink" label={t('Open')} about={t('Open the workflow')} onPress={() => onWorkflow(workflow)} />}
          <Button kind="soft" size="tiny" icon="close" label={t('Show the whole chat')} onPress={onClose} />
        </div>
      </div>
    </div>
  )
}
