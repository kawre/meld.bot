import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { EDITOR, ownerOf, problems as problemsOf } from '../../../core/flow.js'
import { fromServer, t } from '../../i18n'
import { saveTeam } from '../../lib/api'
import type { Account } from '../../lib/useAccounts'
import { newId } from '../../lib/ids'
import { useChats } from '../../lib/useChats'
import { usePresent } from '../../lib/usePresent'
import type { Mirror } from '../../lib/mirror'
import type { FlowEdit, FlowRun, Schedule, Workflow } from '../../types'
import { Button } from '../../ui/Button'
import { Round } from '../../ui/Round'
import { Sheet } from '../../ui/Sheet'
import { AsideButton } from '../Aside'
import { Consent } from '../Consent'
import { PanelResize } from '../PanelResize'
import { CopyButton, Prose } from '../Thread'
import { agentOf, useAgents } from '../../lib/agents'
import { useDismiss } from '../../lib/useDismiss'
import { Press } from '../../ui/Press'
import { Row } from '../../ui/Row'
import { Avatar, useReducedMotion } from '../Agents'
import { Board } from './Board'
import { Code } from './Code'
import { Examples } from './Home'
import { FlowChat } from './FlowChat'
import { RunButton, RunState } from './Runs'
import { ScheduleButton } from './Schedule'
import { useCode } from './useCode'

type Props = {
  mirror: Mirror
  workflow: Workflow
  runs: FlowRun[]
  edits?: FlowEdit[]
  schedule?: Schedule
  accounts: Account[]
  /** The user's own name for the open server. */
  server?: string
  narrow: boolean
  /** On a narrow screen the chat takes the place of the board. */
  chatOpen: boolean
  onChat(open: boolean): void
  onHome(): void
  onNotice(text: string): void
  onAccounts(): void
}

/** One workflow: the board, the chat beside it and its runs. */
export function Editor({ mirror, workflow, runs, edits, schedule, accounts, server, narrow, chatOpen, onChat, onHome, onNotice, onAccounts }: Props) {
  const { id } = workflow
  const present = usePresent()
  const chat = useChats(mirror, { present: present && chatOpen, onProblem: onNotice, onRefused: onAccounts, own: workflow.chat })
  const { active, turn, status, asks } = chat
  const draft = useRef<(text: string) => void>(null)
  const [selected, select] = useState<string | null>(null)

  const reply = String(active?.messages.filter(({ role }) => role === 'user').length ?? 0)
  const missing = useMemo(() => problemsOf(workflow, status?.agents), [workflow, status?.agents])
  const bySteps = useMemo(() => {
    const all = new Map<string, string[]>()
    for (const { step, text } of missing) if (step) all.set(step, [...(all.get(step) ?? []), text])
    return all
  }, [missing])

  // ── Code ──

  const { play, time } = useCode(workflow, edits, useReducedMotion())
  const [codeOpen, showCode] = useState(false)
  const [typed, setTyped] = useState<string | null>(null)
  if (play && !narrow && typed !== reply) {
    setTyped(reply)
    showCode(true)
  }
  const code = (
    <Code
      workflow={workflow}
      play={play}
      time={time}
      selected={selected}
      onSelect={select}
      onSave={(files, before) => mirror.writeWorkflow(id, files, before)}
      onNotice={onNotice}
      onClose={narrow ? undefined : () => showCode(false)}
    />
  )

  // ── Runs ──

  const own = runs.filter((run) => run.workflow === id)
  const current = own.findLast(({ state }) => state === 'working')
  const [shown, setShown] = useState<string | null>(null)
  if (current && shown !== current.id) setShown(current.id)
  const run = own.find((one) => one.id === shown)
  const [result, setResult] = useState(false)
  const complain = useCallback((error: Error) => onNotice(fromServer(error.message)), [onNotice])
  // A new wish changes the board, so an old run would only confuse.
  useEffect(() => setShown(null), [reply])

  const asking = current && workflow.steps.find((step) => current.steps[step.id]?.state === 'asking')?.id
  useEffect(() => {
    if (!asking) return
    window.desktop?.callUser?.()
    if (!document.activeElement?.matches('input, textarea')) select(asking)
  }, [asking])
  useEffect(() => {
    if (run && !current) window.desktop?.callUser?.()
  }, [run?.id, !current])

  const consent = <Consent asks={asks} safe={status?.safe ?? false} onAnswer={chat.answer} />
  return (
    <>
      <main className="main flow">
        <header className="topbar">
          <Round kind="floating" size="large" icon="back" label={t('All workflows')} onPress={onHome} />
          {narrow && (
            <div className="flow-views" role="group" aria-label={workflow.name}>
              <Button kind="quiet" size="tiny" label={t('Board')} pressed={!chatOpen && !codeOpen} onPress={() => {
                showCode(false)
                onChat(false)
              }} />
              <Button kind="quiet" size="tiny" label={t('Code')} pressed={!chatOpen && codeOpen} onPress={() => {
                showCode(true)
                onChat(false)
              }} />
              <Button kind="quiet" size="tiny" label={t('Chat')} pressed={chatOpen} onPress={() => onChat(true)} />
            </div>
          )}
          <div className="topbar-end">
            <Owner workflow={workflow} onChange={(agent) => mirror.editWorkflow(id, [{ op: 'own', agent }]).catch(complain)} />
            {status?.schedules && (
              <ScheduleButton
                workflow={workflow}
                schedule={schedule}
                ready={missing.length === 0}
                server={server ?? status.name}
                onSave={(timing) => mirror.saveSchedule(id, timing)}
                onRemove={() => mirror.removeSchedule(id)}
              />
            )}
            <RunButton
              workflow={workflow}
              runs={own}
              problems={missing}
              onRun={(input) => {
                select(null)
                mirror.runWorkflow(id, newId(), input).catch(complain)
                if (narrow) onChat(false)
              }}
              onStop={(run) => void mirror.stopRun(run).catch(complain)}
              onShow={({ id }) => {
                select(null)
                setShown(id)
                if (narrow) onChat(false)
              }}
              onStep={(step) => {
                setShown(null)
                select(step)
                if (narrow) onChat(false)
              }}
            />
            {!narrow && <Round kind="floating" size="large" icon="command" label={t('Code')} pressed={codeOpen} onPress={() => showCode(!codeOpen)} />}
            {!narrow && <AsideButton open={chatOpen} onPress={() => onChat(!chatOpen)} />}
          </div>
        </header>
        {run && <RunState workflow={workflow} run={run} onAsk={select} onResult={() => setResult(true)} onRetry={() => mirror.retryRun(run.id).catch(complain)} onClose={() => setShown(null)} />}
        <div className="flow-work" data-code={codeOpen || undefined}>
        {codeOpen && code}
        {!(narrow && codeOpen) && <Board
          key={id}
          mirror={mirror}
          workflow={workflow}
          edits={edits}
          run={run}
          problems={bySteps}
          narrow={narrow}
          agent={EDITOR}
          working={Boolean(turn)}
          reply={reply}
          selected={selected}
          onSelect={select}
          onCode={(step) => {
            select(narrow ? null : step)
            showCode(true)
          }}
          onNotice={onNotice}
          invitation={(
            <div className="flow-invitation">
              <h1>{t('Say what should happen, step by step')}</h1>
              <p>{t('Write it in the chat, and the agent will draw it here.')}</p>
              <Examples onPick={(text) => {
                onChat(true)
                draft.current?.(text)
              }} />
            </div>
          )}
        />}
        </div>
        {!narrow && <div className="flow-asks">{consent}</div>}
      </main>
      {chatOpen && !narrow && <PanelResize side="board" />}
      <FlowChat chat={chat} onModel={({ provider, model }) => {
        if (!status?.editor) return
        saveTeam({ [EDITOR]: { provider, model, rev: status.editor.rev } }).then(mirror.setStatus, complain)
      }} onStatus={mirror.setStatus} accounts={accounts} open={chatOpen} insertRef={draft} onNotice={onNotice} onAccounts={onAccounts} />
      {narrow && <div className="flow-asks">{consent}</div>}
      {result && run?.result && (
        <Sheet title={workflow.name} onClose={() => setResult(false)}>
          <div className="ui-sheet-content flow-result"><div className="from-bot"><Prose text={run.result} /></div></div>
          <div className="flow-result-copy"><CopyButton text={run.result} /></div>
        </Sheet>
      )}
    </>
  )
}

function Owner({ workflow, onChange }: { workflow: Workflow; onChange(agent: string): void }) {
  const agents = useAgents()
  const [open, setOpen] = useState(false)
  const area = useRef<HTMLDivElement>(null)
  useDismiss(open, area, () => setOpen(false))
  const owner = ownerOf(workflow, agents)
  const label = t('Looked after by {name}', { name: agentOf(agents, owner).name })
  return (
    <div className="menu-area flow-owner" ref={area}>
      <Press label={label} title={label} aria-expanded={open} aria-haspopup="menu" onPress={() => setOpen(!open)}><Avatar agent={owner} size={28} glance="off" /></Press>
      {open && (
        <div className="ui-menu">
          <p>{t('Only this agent can see, change and run it.')}</p>
          {Object.entries(agents).map(([id, { name }]) => (
            <Row key={id} size="small" lead={<Avatar agent={id} size={22} glance="off" />} title={name} selected={id === owner} onPress={() => {
              setOpen(false)
              if (id !== owner) onChange(id)
            }} />
          ))}
        </div>
      )}
    </div>
  )
}
