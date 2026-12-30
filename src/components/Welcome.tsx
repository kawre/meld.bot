import type { ReactNode } from 'react'
import type { Skill } from '../types'
import { t } from '../i18n'
import { LEAD, useAgent } from '../lib/agents'
import { startersOf } from '../lib/skills'
import { Button } from '../ui/Button'
import { Companion } from './Companion'
import { Quote } from './Origin'

/** The main chat before anything was said: Meld Bot peeks over the message field, which waits in the middle, and watches what you write. */
export function Welcome() {
  const { greeting } = useAgent(LEAD)
  return <Hello title={greeting} />
}

type NewThreadProps = {
  /** What goes along from another chat. */
  quote?: string
  onDrop?(): void
}

/** A thread that begins with the first message. */
export function NewThread({ quote, onDrop }: NewThreadProps) {
  return (
    <Hello title={quote ? t('What about this?') : t('What is this thread about?')}>
      {quote ? <Quote text={quote} onDrop={onDrop} /> : <p>{t('It starts clean. Meld Bot has the same memory, skills and tools here, but the talk stays out of the main chat until you send the outcome there.')}</p>}
    </Hello>
  )
}

function Hello({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="welcome column">
      <div className="welcome-text">
        <h1>{title}</h1>
        {children}
      </div>
      <div className="peek"><Companion agent={LEAD} working={false} size={104} /></div>
    </div>
  )
}

/** Below the field: what to start with. */
export function Starters({ skills, insert }: { skills?: Skill[]; insert(text: string): void }) {
  const { name, prompts } = useAgent(LEAD)
  return (
    <div className="starters column" role="group" aria-label={t('Suggestions · {name}', { name })}>
      {startersOf(prompts, skills).map(([title, text]) => <Button key={title} kind="soft" size="small" label={title} onPress={() => insert(text)} />)}
    </div>
  )
}
