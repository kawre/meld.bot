import { chatOf } from '../../../core/flow.js'
import { titleOf } from '../../../core/title.js'
import { fromServer, t } from '../../i18n'
import { LEAD } from '../../lib/agents'
import type { Mirror } from '../../lib/mirror'
import type { Account } from '../../lib/useAccounts'
import type { Answer, Ask, Attachment, FlowEdit, FlowRun, Status, Workflow } from '../../types'
import { Editor } from './Editor'
import { Home } from './Home'
import './workflow.css'

const newId = () => crypto.randomUUID()

type Props = {
  mirror: Mirror
  status: Status | null
  workflows: Workflow[]
  runs: FlowRun[]
  edits: Record<string, FlowEdit[]>
  /** The open workflow; without it the list shows. */
  open?: Workflow
  accounts: Account[]
  narrow: boolean
  chatOpen: boolean
  onChat(open: boolean): void
  onOpen(id: string): void
  onRemove(id: string): void
  /** Requests of agents that wait for an answer. */
  asks: Ask[]
  onAnswer(id: string, answer: Answer): void
  onSidebar(): void
  onNotice(text: string): void
  onAccounts(): void
}

/** Everything about workflows, loaded only when the user goes there. */
export default function Workflows({ mirror, status, workflows, runs, edits, open, accounts, narrow, chatOpen, onChat, onOpen, onRemove, asks, onAnswer, onSidebar, onNotice, onAccounts }: Props) {
  if (open) {
    return (
      <Editor
        key={open.id}
        mirror={mirror}
        workflow={open}
        runs={runs}
        edits={edits[open.id]}
        accounts={accounts}
        narrow={narrow}
        chatOpen={chatOpen}
        onChat={onChat}
        onHome={() => onOpen('')}
        onNotice={onNotice}
        onAccounts={onAccounts}
      />
    )
  }

  async function create(name: string, first?: { text: string; files: Attachment[]; think: boolean }) {
    const id = newId()
    const made = mirror.createWorkflow(id, name)
    onOpen(id)
    try {
      await made
      if (!first) return
      const { text, files, think } = first
      mirror.send({ chat: chatOf(id), agent: LEAD, think, message: { id: newId(), role: 'user', text, at: Date.now(), ...(files.length > 0 && { files }) } })
    } catch (error) {
      onNotice(fromServer((error as Error).message))
    }
  }
  return (
    <Home
      narrow={narrow}
      workflows={workflows}
      runs={runs}
      status={status}
      asks={asks}
      onAnswer={onAnswer}
      onSidebar={onSidebar}
      onOpen={onOpen}
      onIdea={(text, files, think) => {
        if (status && !(status.agents[LEAD] ?? status).ready) {
          onAccounts()
          return false
        }
        void create(titleOf({ text, files }), { text, files, think })
        return true
      }}
      onEmpty={() => void create(t('New workflow'))}
      onRemove={onRemove}
      onNotice={onNotice}
    />
  )
}
