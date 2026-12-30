import { useRef, useState, type CSSProperties, type Ref } from 'react'
import { t } from '../../i18n'
import { EDITOR } from '../../../core/flow.js'
import { useAgent } from '../../lib/agents'
import type { Account } from '../../lib/useAccounts'
import type { Goal } from '../../lib/pending'
import type { useChats } from '../../lib/useChats'
import type { Assignment, Status } from '../../types'
import { Spinner } from '../../ui/Spinner'
import { AccessMode } from '../AccessMode'
import { Composer } from '../Composer'
import { ModelInfo } from '../ModelInfo'
import { ModelPicker } from '../ModelPicker'
import { PendingChoice } from '../PendingChoice'
import { Thread } from '../Thread'

type Props = {
  chat: ReturnType<typeof useChats>
  onModel(value: Assignment): void
  onStatus(status: Status): void
  accounts: Account[]
  open: boolean
  insertRef: Ref<(text: string) => void>
  onNotice(text: string): void
  /** Opens the accounts, when the agent has none. */
  onAccounts(): void
}

/** The chat beside the board, where the user says what to build. */
export function FlowChat({ chat, onModel, onStatus, accounts, open, insertRef, onNotice, onAccounts }: Props) {
  const { active, line, turn, status, loaded, online } = chat
  const [think, setThink] = useState(false)
  const [goal, setGoal] = useState<Goal>()
  const input = useRef<HTMLTextAreaElement>(null)
  const { color } = useAgent(EDITOR)
  const editor = status?.editor
  return (
    <aside className="aside flow-chat" id="aside" aria-label={t('Chat beside the board')} inert={!open}>
      <div className="flow-talk" style={{ '--agent': color } as CSSProperties}>
        <header className="topbar">
          {status?.editable && editor && <ModelPicker status={status} accounts={accounts} value={editor} onChange={onModel} />}
        </header>
        {loaded || online === false ? (
          <Thread
            key={active?.id ?? 'new'}
            chat={{ ...(active ?? { id: '', title: '', updatedAt: 0, messages: [] }), agent: EDITOR }}
            blocked={chat.blocked}
            turn={turn}
            line={line}
            goal={goal}
            onRetry={() => chat.retry(think)}
            onPicture={chat.loadPicture}
            onChoose={(message, answer, reply) => chat.answerChoice(message, answer, reply, think)}
            react={chat.canReact ? chat.react : undefined}
          />
        ) : <div className="loading"><Spinner size="large" label={t('Loading chats…')} /></div>}
        <div className="column dock">
          <PendingChoice messages={active?.messages} turn={turn} onShow={(id) => setGoal({ id })} />
          <Composer
            busy={Boolean(turn)}
            input={input}
            insertRef={insertRef}
            agent={EDITOR}
            suggestion={active?.next}
            slot={active?.id}
            dictation={status?.dictation}
            skills={status?.shared?.skills ?? []}
            think={think}
            onThink={setThink}
            onNotice={onNotice}
            onSend={(text, files) => {
              if (status && !(editor ?? status).ready) {
                onAccounts()
                return false
              }
              chat.send(text, files, think, EDITOR)
              return true
            }}
            onStop={() => active && chat.stop(active.id)}
          />
          <div className="dock-foot">
            {chat.canSetAccess && <AccessMode mode={chat.access} safe={status?.safe ?? false} onChange={chat.setAccess} />}
            <ModelInfo job={editor} accounts={accounts} messages={active?.messages} filled={active?.filled} status={status} think={think} onStatus={onStatus} />
          </div>
        </div>
      </div>
    </aside>
  )
}
