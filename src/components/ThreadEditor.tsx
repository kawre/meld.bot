import { useState } from 'react'
import { MAX_GOAL } from '../../core/marks.js'
import { t } from '../i18n'
import { markOf } from '../lib/marks'
import type { Chat, ThreadLook } from '../types'
import { Button } from '../ui/Button'
import { Field } from '../ui/Field'
import { Sheet } from '../ui/Sheet'
import { Switch } from '../ui/Switch'
import { LookPicker } from './LookPicker'
import { ThreadIcon } from './ThreadIcon'

type Props = { chat: Chat; canKeep: boolean; onSave(look: ThreadLook): void; onClose(): void }

/** The name, look and purpose of a thread that is already there. */
export function ThreadEditor({ chat, canKeep, onSave, onClose }: Props) {
  const [title, setTitle] = useState(chat.title)
  const [goal, setGoal] = useState(chat.goal ?? '')
  const [local, setLocal] = useState(Boolean(chat.local))
  const [mark, setMark] = useState(() => markOf(chat))
  return (
    <Sheet title={t('Thread')} onClose={onClose}>
      <form
        className="ui-sheet-form"
        onSubmit={(event) => {
          event.preventDefault()
          const name = title.trim()
          onSave({ ...(name && name !== chat.title && { title: name }), ...mark, goal: goal.trim(), ...(local !== Boolean(chat.local) && { local }) })
          onClose()
        }}
      >
        <div className="ui-sheet-content thread-editor">
          <div className="thread-editor-head">
            <ThreadIcon look={mark} size={52} />
            <Field label={t('Name of the thread')} maxLength={80} required value={title} onChange={({ target }) => setTitle(target.value)} />
          </div>
          <Field
            above
            multiline
            label={t('Purpose')}
            rows={4}
            maxLength={MAX_GOAL}
            value={goal}
            onChange={({ target }) => setGoal(target.value)}
            placeholder={t('What this thread is for and what to keep to in it. Meld Bot has it in mind with every message.')}
          />
          <LookPicker {...mark} onChange={(change) => setMark({ ...mark, ...change })} />
          {canKeep && <Switch label={t('Keep only in this thread')} note={t('Nothing from here goes to the shared memory, and other chats cannot look inside. What is already remembered stays.')} checked={local} onChange={({ target }) => setLocal(target.checked)} />}
        </div>
        <div className="ui-sheet-actions"><Button submit label={t('Save')} /></div>
      </form>
    </Sheet>
  )
}
