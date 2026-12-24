import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { EDITOR, problems as problemsOf } from '../../../core/flow.js'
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
import { Board } from './Board'
import { Examples } from './Home'
import { FlowChat } from './FlowChat'
import { RunButton, RunState } from './Runs'
import { ScheduleButton } from './Schedule'

type Props = {
  mirror: Mirror
  workflow: Workflow
  runs: FlowRun[]
  edits?: FlowEdit[]
  schedule?: Schedule
  accounts: Account[]
  narrow: boolean
  /** On a narrow screen the chat takes the place of the board. */
  chatOpen: boolean
  onChat(open: boolean): void
  onHome(): void
  onNotice(text: string): void
  onAccounts(): void
}

/** One workflow: the board, the chat beside it and its runs. */
export function Editor({ mirror, workflow, runs, edits, schedule, accounts, narrow, chatOpen, onChat, onHome, onNotice, onAccounts }: Props) {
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
              <Button kind="quiet" size="tiny" label={t('Board')} pressed={!chatOpen} onPress={() => onChat(false)} />
              <Button kind="quiet" size="tiny" label={t('Chat')} pressed={chatOpen} onPress={() => onChat(true)} />
            </div>
          )}
          <div className="topbar-end">
            {status?.schedules && (
              <ScheduleButton
                workflow={workflow}
                schedule={schedule}
                ready={missing.length === 0}
                server={status.name}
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
            {!narrow && <AsideButton open={chatOpen} onPress={() => onChat(!chatOpen)} />}
          </div>
        </header>
        {run && <RunState workflow={workflow} run={run} onAsk={select} onResult={() => setResult(true)} onClose={() => setShown(null)} />}
        <Board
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
        />
        {!narrow && <div className="flow-asks">{consent}</div>}
      </main>
      {chatOpen && !narrow && <PanelResize side="board" />}
      <FlowChat chat={chat} onModel={({ provider, model }) => {
        if (!status?.editor) return
        saveTeam({ [EDITOR]: { provider, model, rev: status.editor.rev } }).then(mirror.setStatus, complain)
      }} accounts={accounts} open={chatOpen} insertRef={draft} onNotice={onNotice} onAccounts={onAccounts} />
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
