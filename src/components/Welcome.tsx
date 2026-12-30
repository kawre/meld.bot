import { useState } from 'react'
import { MAX_GOAL } from '../../core/marks.js'
import type { Chat, Skill, ThreadLook } from '../types'
import { t } from '../i18n'
import { LEAD, useAgent } from '../lib/agents'
import { markOf, templates } from '../lib/marks'
import { startersOf } from '../lib/skills'
import { Button } from '../ui/Button'
import { Field } from '../ui/Field'
import { Icon } from '../ui/Icon'
import { Press } from '../ui/Press'
import { Round } from '../ui/Round'
import { Companion } from './Companion'
import { LookPicker } from './LookPicker'
import { Quote } from './Origin'
import { ThreadIcon } from './ThreadIcon'

/** The main chat before anything was said: Meld Bot peeks over the message field, which waits in the middle, and watches what you write. */
export function Welcome() {
  const { greeting } = useAgent(LEAD)
  return <Hello title={greeting} />
}

type NewThreadProps = {
  look: ThreadLook
  /** Threads already there, so that the new one gets a colour of its own. */
  others: Chat[]
  onChange(look: ThreadLook): void
  onCreate(): void
  /** The thread it is going to hang under. */
  under?: Chat
  /** Puts it on the first level instead. */
  onTop?(): void
  /** What goes along from another chat. */
  quote?: string
  onDrop?(): void
}

/** A thread before it begins: what it is for and how to recognize it. The first message is enough too. */
export function NewThread({ look, others, onChange, onCreate, under, onTop, quote, onDrop }: NewThreadProps) {
  const [picking, pick] = useState(false)
  const mark = markOf(look, others)
  const change = (part: ThreadLook) => onChange({ ...look, ...part })
  return (
    <form
      className="new-thread column"
      onSubmit={(event) => {
        event.preventDefault()
        if (look.title?.trim()) onCreate()
      }}
    >
      <div className="new-thread-head">
        <Press className="new-thread-icon" label={t('Icon and color')} title={t('Icon and color')} aria-expanded={picking} onPress={() => pick(!picking)}>
          <ThreadIcon look={mark} size={56} />
          <span className="new-thread-edit"><Icon name="edit" size={11} /></span>
        </Press>
        <div className="new-thread-text">
          <Field bare className="new-thread-name" label={t('Name of the thread')} placeholder={t('e.g. Travel')} maxLength={80} autoComplete="off" value={look.title ?? ''} onChange={({ target }) => change({ title: target.value })} />
          <Field bare multiline className="new-thread-goal" label={t('Purpose')} placeholder={t('What is it for? Meld Bot will keep to it here (optional)')} rows={2} maxLength={MAX_GOAL} value={look.goal ?? ''} onChange={({ target }) => change({ goal: target.value })} />
        </div>
      </div>
      {under && (
        <p className="new-thread-under">
          <Icon name="fromMain" size={14} />
          <span>{t('Under: {title}', { title: under.title })}</span>
          {!quote && onTop && <Round size="tiny" icon="close" label={t('Put it on the first level')} onPress={onTop} />}
        </p>
      )}
      {quote && <Quote text={quote} onDrop={onDrop} />}
      {picking && <LookPicker {...mark} onChange={change} />}
      <div className="new-thread-foot">
        {look.title?.trim() || look.goal?.trim() ? (
          <>
            <Button submit size="small" kind="soft" icon="add" label={t('Add to the list')} disabled={!look.title?.trim()} />
            <small>{t('or write the first message below')}</small>
          </>
        ) : !quote && !under && !picking && templates.map(({ name, icon, color, goal }) => (
          <Button key={name} kind="soft" size="small" lead={<ThreadIcon look={{ icon, color }} size={20} />} label={t(name)} onPress={() => onChange({ title: t(name), icon, color, goal: t(goal) })} />
        ))}
      </div>
    </form>
  )
}

function Hello({ title }: { title: string }) {
  return (
    <div className="welcome column">
      <div className="welcome-text">
        <h1>{title}</h1>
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
