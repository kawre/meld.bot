import { useRef, useState } from 'react'
import { t, type Text } from '../../i18n'
import { LEAD } from '../../lib/agents'
import type { Answer, Ask, Attachment, FlowRun, Status, Workflow } from '../../types'
import { Button } from '../../ui/Button'
import { Icon } from '../../ui/Icon'
import { Round } from '../../ui/Round'
import { Row } from '../../ui/Row'
import { Avatar } from '../Agents'
import { Companion } from '../Companion'
import { Composer } from '../Composer'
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
  workflows: Workflow[]
  runs: FlowRun[]
  status: Status | null
  asks: Ask[]
  onAnswer(id: string, answer: Answer): void
  onSidebar(): void
  onOpen(id: string): void
  /** Makes a workflow from an idea. False when nobody could work on it now. */
  onIdea(text: string, files: Attachment[], think: boolean): boolean
  onEmpty(): void
  onRemove(id: string): void
  onNotice(text: string): void
}

/** The workflows. A new one begins with an idea. */
export function Home({ narrow, workflows, runs, status, asks, onAnswer, onSidebar, onOpen, onIdea, onEmpty, onRemove, onNotice }: Props) {
  const draft = useRef<(text: string) => void>(null)
  const input = useRef<HTMLTextAreaElement>(null)
  const [think, setThink] = useState(false)
  const [asked, ask] = useState<string | null>(null)
  const sorted = workflows.toSorted((a, b) => b.updatedAt - a.updatedAt)
  return (
    <main className="main flow-home" data-empty data-some={sorted.length > 0 || undefined}>
      {narrow && <header className="topbar"><Round kind="floating" size="large" icon="panel" label={t('Agents panel')} aria-controls="history" onPress={onSidebar} /></header>}
      <div className="welcome column">
        <h1>{t('What should happen, step by step?')}</h1>
        <div className="peek"><Companion agent={LEAD} working={false} size={104} /></div>
      </div>
      <div className="column dock">
        {/* An agent in a run may be waiting for an answer while its board is closed. */}
        <Consent asks={asks} safe={status?.safe ?? false} onAnswer={onAnswer} />
        <Composer
          busy={false}
          input={input}
          insertRef={draft}
          agent={LEAD}
          skills={[]}
          think={think}
          onThink={setThink}
          onSend={(text, files) => onIdea(text, files, think)}
          onStop={() => {}}
          onNotice={onNotice}
        />
      </div>
      <div className="flow-shelf column">
        <Examples onPick={(text) => draft.current?.(text)} />
        {sorted.length > 0 && (
          <ul className="flow-list" aria-label={t('Workflows')}>
            {sorted.map(({ id, name, steps }) => {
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
        )}
        <Button className="flow-blank" kind="quiet" size="tiny" icon="add" label={t('Empty board')} disabled={status?.workflows === false} onPress={onEmpty} />
      </div>
    </main>
  )
}
