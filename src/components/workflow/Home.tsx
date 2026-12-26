import { type ReactNode, useState } from 'react'
import { t, type Text } from '../../i18n'
import { agentOf, flowsByAgent, useAgents } from '../../lib/agents'
import { inLine, managed, nextRun, progress, rhythm } from '../../lib/schedules'
import type { Answer, Ask, FlowRun, Schedule, Status, Workflow } from '../../types'
import { Button } from '../../ui/Button'
import { Icon } from '../../ui/Icon'
import { Round } from '../../ui/Round'
import { Row } from '../../ui/Row'
import { Spinner } from '../../ui/Spinner'
import { Avatar } from '../Agents'
import { Consent } from '../Consent'
import { outcomes, whenOf } from './Runs'

const examples: [title: Text, text: Text][] = [
  ['News in brief', 'Find three important news stories on a topic I give, check whether the sources are good, and write a short summary.'],
  ['Dinners for a week', 'Ask me what I have in the fridge, plan dinners for the whole week, and make a shopping list.'],
  ['A careful letter', 'Write a letter from my notes. Check whether it is polite and clear, and if it is not, correct it.'],
]
export function Examples({ onPick }: { onPick(text: string): void }) {
  return (
    <div className="flow-examples" role="group" aria-label={t('Examples')}>
      {examples.map(([title, text]) => <Button key={title} kind="soft" size="small" label={t(title)} onPress={() => onPick(t(text))} />)}
    </div>
  )
}

type Props = {
  narrow: boolean
  nav?: ReactNode
  loaded?: boolean
  workflows: Workflow[]
  runs: FlowRun[]
  schedules: Schedule[]
  status: Status | null
  asks: Ask[]
  onAnswer(id: string, answer: Answer): void
  onOpen(id: string): void
  onCreate(): void
  onRemove(id: string): void
}

/** The workflows under their agents, with an option to add a new workflow. */
export function Home({ narrow, nav, loaded = true, workflows, runs, schedules, status, asks, onAnswer, onOpen, onCreate, onRemove }: Props) {
  const [asked, ask] = useState<string | null>(null)
  const agents = useAgents()
  const groups = flowsByAgent(agents, workflows)
  const nameOf = (id: string) => workflows.find((one) => one.id === id)?.name
  const face = (by?: string) => <span className="flow-crew-faces">{by && agents[by] ? <Avatar agent={by} size={26} /> : <Icon name={by === 'user' ? 'user' : 'workflow'} size={18} />}</span>
  const running = runs.filter(({ state }) => state === 'working').toReversed()
  const planned = schedules.filter(({ on }) => on).toSorted((a, b) => (a.next ?? 0) - (b.next ?? 0))
  return (
    <main className="main pane flow-home">
      {narrow && nav && <header className="topbar">{nav}</header>}
      <div className="pane-body">
        <div className="pane-head">
          <h1>{t('Workflows')}</h1>
          <Button kind="strong" size="small" icon="add" label={t('New workflow')} disabled={status?.workflows === false} onPress={onCreate} />
        </div>
        {/* An agent in a run may be waiting for an answer while its board is closed. */}
        <Consent asks={asks} safe={status?.safe ?? false} onAnswer={onAnswer} />
        {running.length > 0 && (
          <section className="flow-now">
            <h2>{t('Running now')}</h2>
            <ul className="flow-list" aria-label={t('Running now')}>
              {running.map((run) => (
                <li key={run.id}>
                  <Row lead={face(run.by)} title={nameOf(run.workflow)} note={[managed(agents, run.by), inLine(run) ? t('Waits in line') : progress(run), whenOf(run.startedAt)].filter(Boolean).join(' · ')} trail={inLine(run) ? <Icon name="clock" size={15} /> : <Spinner />} onPress={() => onOpen(run.workflow)} />
                </li>
              ))}
            </ul>
          </section>
        )}
        {planned.length > 0 && (
          <section className="flow-now">
            <h2>{t('Scheduled')}</h2>
            <ul className="flow-list" aria-label={t('Scheduled')}>
              {planned.map((schedule) => (
                <li key={schedule.id}>
                  <Row lead={face(schedule.by)} title={nameOf(schedule.id)} note={[managed(agents, schedule.by), rhythm(schedule), nextRun(schedule)].filter(Boolean).join(' · ')} trail={schedule.last && schedule.last.state !== 'started' ? <Icon name="warning" size={15} /> : undefined} onPress={() => onOpen(schedule.id)} />
                </li>
              ))}
            </ul>
          </section>
        )}
        {!loaded && groups.length === 0 ? <div className="loading" data-now><Spinner size="large" label={t('Loading…')} /></div> : groups.length > 0 ? groups.map(([owner, flows]) => (
          <section key={owner} className="flow-group">
            <h2 id={`flows-of-${owner}`}><Avatar agent={owner} size={22} glance="off" />{agentOf(agents, owner).name}</h2>
            <ul className="flow-list" aria-labelledby={`flows-of-${owner}`}>
              {flows.map(({ id, name, steps }) => {
                const crew = [...new Set(steps.flatMap(({ agent }) => agent ?? []))].slice(0, 4)
                const last = runs.findLast(({ workflow }) => workflow === id)
                const count = steps.filter(({ kind }) => kind !== 'start' && kind !== 'end').length
                return (
                  <li key={id}>
                    <Row
                      lead={<span className="flow-crew-faces">{crew.length > 0 ? crew.map((agent) => <Avatar key={agent} agent={agent} size={26} />) : <Icon name="workflow" size={18} />}</span>}
                      title={name}
                      note={[t('Steps: {count}', { count }), last && `${t(outcomes[last.state])}, ${whenOf(last.startedAt)}`].filter(Boolean).join(' · ')}
                      onPress={() => onOpen(id)}
                    />
                    {asked === id
                      ? <Button className="remove" kind="raised" size="tiny" danger autoFocus label={t('Remove for good?')} onBlur={() => ask(null)} onPress={() => onRemove(id)} />
                      : <Round className="remove" icon="remove" label={t('Remove: {name}', { name })} onPress={() => ask(id)} />}
                  </li>
                )
              })}
            </ul>
          </section>
        )) : (
          <div className="ui-empty">
            <Icon name="workflow" size={28} />
            <p>{t('No workflows yet')}</p>
            <Button kind="soft" size="small" icon="add" label={t('New workflow')} disabled={status?.workflows === false} onPress={onCreate} />
          </div>
        )}
      </div>
    </main>
  )
}
