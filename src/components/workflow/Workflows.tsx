import type { ReactNode } from 'react'
import { fromServer, t } from '../../i18n'
import { newId } from '../../lib/ids'
import type { Mirror } from '../../lib/mirror'
import type { Account } from '../../lib/useAccounts'
import type { Answer, Ask, FlowEdit, FlowRun, Schedule, Status, Workflow } from '../../types'
import { Editor } from './Editor'
import { Home } from './Home'
import './workflow.css'

type Props = {
  mirror: Mirror
  status: Status | null
  /** The user's own name for the open server. */
  server?: string
  loaded: boolean
  workflows: Workflow[]
  runs: FlowRun[]
  edits: Record<string, FlowEdit[]>
  schedules: Schedule[]
  /** The open workflow; without it the list shows. */
  open?: Workflow
  accounts: Account[]
  narrow: boolean
  nav?: ReactNode
  chatOpen: boolean
  onChat(open: boolean): void
  onOpen(id: string): void
  onRemove(id: string): void
  /** Requests of agents that wait for an answer. */
  asks: Ask[]
  onAnswer(id: string, answer: Answer): void
  onNotice(text: string): void
  onAccounts(): void
}

/** Everything about workflows, loaded only when the user goes there. */
export default function Workflows({ mirror, status, server, loaded, workflows, runs, edits, schedules, open, accounts, narrow, nav, chatOpen, onChat, onOpen, onRemove, asks, onAnswer, onNotice, onAccounts }: Props) {
  if (open) {
    return (
      <Editor
        key={open.id}
        mirror={mirror}
        workflow={open}
        server={server}
        runs={runs}
        edits={edits[open.id]}
        schedule={schedules.find(({ id }) => id === open.id)}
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

  async function create(name: string) {
    const id = newId()
    const made = mirror.createWorkflow(id, name)
    onOpen(id)
    try {
      await made
    } catch (error) {
      onNotice(fromServer((error as Error).message))
      onOpen('')
    }
  }
  return (
    <Home
      narrow={narrow}
      nav={nav}
      loaded={loaded}
      workflows={workflows}
      runs={runs}
      schedules={schedules}
      status={status}
      asks={asks}
      onAnswer={onAnswer}
      onOpen={onOpen}
      onCreate={() => void create(t('New workflow'))}
      onRemove={onRemove}
    />
  )
}
