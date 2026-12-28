import { router, useLocalSearchParams } from 'expo-router'
import { useState, useSyncExternalStore } from 'react'
import { LIMITS, ownerOf, problems, tidy } from '../../../core/flow'
import { fromServer, t } from '../../../src/i18n'
import { flowsByAgent, useAgents } from '../../../src/lib/agents'
import { flowAsks } from '../../../src/lib/asks'
import { lasted } from '../../../src/lib/flow/time'
import { clockAt, inLine, managed, nextRun, progress, rhythm } from '../../../src/lib/schedules'
import { plainProblem } from '../../../src/lib/technical'
import type { FlowRun, Schedule, Workflow } from '../../../src/types'
import { useConversations } from '../chats'
import { useConsent } from '../useConsent'
import { Face } from '../Face'
import { newId, states, waiting } from '../flow'
import { Board, StepDetails } from '../Board'
import { Action, Group, Panel, Problem } from '../Panel'
import { ScheduleEditor } from '../Schedule'
import { Raw, Technical } from '../Technical'
import { Button } from '../ui/Button'
import { Field } from '../ui/Field'
import { Icon } from '../ui/Icon'
import { Label } from '../ui/Label'
import { Row } from '../ui/Row'
import { Spinner } from '../ui/Spinner'

const open = (id: string, step?: string) => router.push({ pathname: '/workflows', params: { id, ...(step && { step }) } })
const caption = (run: FlowRun) => t(waiting(run) ? 'Waits for you' : inLine(run) ? 'Waits in line' : states[run.state])

export default function Workflows() {
  const { mirror, online, status, answer } = useConversations()
  const agents = useAgents()
  const { workflows, runs, schedules, asks } = useSyncExternalStore(mirror.subscribe, mirror.read)
  const { id, step } = useLocalSearchParams<{ id?: string; step?: string }>()
  const flow = workflows.find(f => f.id === id)
  useConsent(flowAsks(asks, workflows), status?.safe ?? false, answer)
  const [name, set] = useState('')
  const loading = online === null && workflows.length === 0
  if (id && loading) return <Panel title={t('Workflows')}><Spinner size="large" label={t('Loading…')} /></Panel>
  if (id && !flow) return <Panel title={t('Workflows')}><Problem message={t('This workflow no longer exists.')} /></Panel>
  if (flow && step && Object.hasOwn(flow.files, step)) return <Panel title={step}><Label kind="footnote" selectable>{flow.files[step]}</Label></Panel>
  if (flow && step) return <Panel title={flow.steps.find(s => s.id === step)?.title ?? flow.name}><StepDetails flow={flow} id={step} /></Panel>
  if (flow) return <Panel title={flow.name}><Editor flow={flow} runs={runs.filter(r => r.workflow === flow.id).reverse()} schedule={schedules.find(one => one.id === flow.id)} /></Panel>
  const face = (by?: string) => by && agents[by] ? { lead: <Face agent={by} size={28} /> } : { icon: by === 'user' ? 'user' as const : 'workflow' as const }
  const nameOf = (id: string) => workflows.find(f => f.id === id)?.name
  const running = runs.filter(r => r.state === 'working').reverse()
  const planned = schedules.filter(one => one.on).sort((a, b) => (a.next ?? 0) - (b.next ?? 0))
  return <Panel title={t('Workflows')}>
    {!online && !loading && <Problem message={t('No connection')} />}
    <Field label={t('Name of the workflow')} placeholder={t('Name of the workflow')} value={name} onChangeText={set} maxLength={LIMITS.name} />
    <Action label={t('New workflow')} disabled={!online} work={async () => {
      const id = newId()
      await mirror.createWorkflow(id, name.trim() || t('New workflow'))
      set('')
      open(id)
    }} />
    {running.length > 0 && <Group title={t('Running now')}>
      {running.map(r => <Row key={r.id} {...face(r.by)} title={nameOf(r.workflow)}
        note={[managed(agents, r.by), inLine(r) ? t('Waits in line') : progress(r), clockAt(r.startedAt)].filter(Boolean).join(' · ')} trail={<Spinner />} onPress={() => open(r.workflow)} />)}
    </Group>}
    {planned.length > 0 && <Group title={t('Scheduled')}>
      {planned.map(one => <Row key={one.id} {...face(one.by)} title={nameOf(one.id)}
        note={[managed(agents, one.by), rhythm(one), nextRun(one)].filter(Boolean).join(' · ')}
        trail={one.last && one.last.state !== 'started' ? <Icon name="warning" size={16} /> : undefined} onPress={() => open(one.id)} />)}
    </Group>}
    {loading && <Spinner size="large" label={t('Loading…')} />}
    {flowsByAgent(agents, workflows).map(([owner, flows]) => <Group key={owner} title={agents[owner].name}>
      {flows.map(f => {
        const run = runs.findLast(r => r.workflow === f.id)
        return <Row key={f.id} icon={run && waiting(run) ? 'question' : 'workflow'} title={f.name}
          note={[t('Steps: {count}', { count: f.steps.length }), run && caption(run)].filter(Boolean).join(' · ')} onPress={() => open(f.id)} />
      })}
    </Group>)}
  </Panel>
}

function Editor({ flow, runs, schedule }: { flow: Workflow; runs: FlowRun[]; schedule?: Schedule }) {
  const { mirror, status, online } = useConversations()
  const agents = useAgents()
  const [name, rename] = useState<string>()
  const [input, set] = useState('')
  const [picked, pick] = useState('')
  const missing = problems(flow, status?.agents)
  const files = Object.keys(flow.files)
  const cleanup = tidy(flow)
  const active = runs.find(r => r.state === 'working')
  const run = active ?? runs.find(r => r.id === picked) ?? runs[0]
  const title = (id: string) => flow.steps.find(step => step.id === id)?.title ?? id
  return <>
    {!online && <Problem message={t('No connection')} />}
    {active && <Action label={t('Stop the workflow')} disabled={!online} work={() => mirror.stopRun(active.id)} />}
    {active && Object.entries(active.steps).map(([id, state]) => state.state === 'asking' &&
      <Answer key={active.id + id} run={active.id} step={id} question={flow.steps.find(s => s.id === id)?.text || title(id)} />)}
    <Button label={t('Chat beside the board')} icon="chats" onPress={() => router.push({ pathname: '/chat', params: { workflow: flow.chat } })} />
    {flow.steps.length === 1 && <Label muted>{t('Write it in the chat, and the agent will draw it here.')}</Label>}
    <Board flow={flow} run={run} edit={id => open(flow.id, id)} />
    {files.length > 0 && <Group title={t('Code')}>
      {files.map(path => <Row key={path} icon="file" title={path} onPress={() => open(flow.id, path)} />)}
    </Group>}
    {cleanup.length > 0 && <Action label={t('Tidy up')} disabled={!online} work={() => mirror.editWorkflow(flow.id, cleanup)} />}
    {!active && (missing.length ? <Group title={t('Before it can run:')}>
      {missing.map(({ step, text }, i) => <Label key={i} muted>{step && title(step) + ' · '}{fromServer(text)}</Label>)}
    </Group> : <>
      <Field above multiline label={flow.steps.find(s => s.kind === 'start')?.text || t('What to work on (optional)')}
        value={input} onChangeText={set} maxLength={LIMITS.input} />
      <Action label={t('Run the workflow')} disabled={!online} work={async () => {
        await mirror.runWorkflow(flow.id, newId(), input)
        pick('')
      }} />
    </>)}
    {status?.schedules && <ScheduleEditor flow={flow} schedule={schedule} />}
    {run && <Group title={t('Last runs')}>
      {runs.map(r => <Row key={r.id} title={caption(r)} note={new Date(r.startedAt).toLocaleString()}
        selected={run.id === r.id} disabled={!!active} onPress={() => pick(r.id)} />)}
      {(run.state === 'failed' || run.state === 'stopped') && <Action label={t('Go on from the step that did not work')} disabled={!online || !!active} work={() => mirror.retryRun(run.id)} />}
      {!!run.input && <Label muted selectable>{run.input}</Label>}
      {!!run.result && <Label selectable>{run.result}</Label>}
      {Object.entries(run.steps).map(([id, s]) => <Group key={id} title={title(id) + ' · ' + t(states[s.state])}>
        {s.answer && <Label>{t(s.answer === 'yes' ? 'Yes' : 'No')}</Label>}
        {!!s.text && (s.json ? <Label muted>{t('This step returned data.')}</Label> : <Label selectable>{s.text}</Label>)}
        {!!s.error && <Problem message={plainProblem(s.error).text} />}
        {!!s.startedAt && !!s.endedAt && <Label muted>{t('Took {time}', { time: lasted(s.endedAt - s.startedAt) })}</Label>}
        {!!s.note && <Label muted>{s.note.split('\n').map(line => fromServer(line)).join('\n')}</Label>}
        <StepData step={s} script={flow.steps.find(one => one.id === id)?.kind === 'script'} />
      </Group>)}
    </Group>}
    <Group title={t('Looked after by {name}', { name: agents[ownerOf(flow, agents)]?.name ?? '' })}>
      <Label muted>{t('Only this agent can see, change and run it.')}</Label>
      {Object.entries(agents).map(([id, a]) => <Row key={id} title={a.name} selected={ownerOf(flow, agents) === id} disabled={!online}
        onPress={() => void mirror.editWorkflow(flow.id, [{ op: 'own', agent: id }]).catch(() => {})} />)}
    </Group>
    <Field above label={t('Name of the workflow')} value={name ?? flow.name} onChangeText={rename} maxLength={LIMITS.name} />
    {name !== undefined && name.trim() !== flow.name && <Action label={t('Rename')} disabled={!online || !name.trim()} work={async () => {
      await mirror.editWorkflow(flow.id, [{ op: 'rename', name: name.trim() }])
      rename(undefined)
    }} />}
    <Action danger label={t('Remove the workflow')} disabled={!online || !!active} work={async () => {
      await mirror.removeWorkflow(flow.id)
      router.back()
    }} />
  </>
}

function StepData({ step: { text, json, error, log }, script }: { step: FlowRun['steps'][string]; script: boolean }) {
  const technical = error && plainProblem(error).technical
  const data = json && text
  const printed = script && log
  if (!technical && !data && !printed) return null
  return <Technical>
    {!!technical && <Raw text={technical} />}
    {!!data && <Raw text={JSON.stringify(JSON.parse(data), null, 2)} />}
    {!!printed && <Raw title={t('What it printed')} text={printed} />}
  </Technical>
}

function Answer({ run, step, question }: { run: string; step: string; question: string }) {
  const [text, set] = useState('')
  const { mirror, online } = useConversations()
  return <Group title={question}>
    <Field above multiline label={t('Your answer')} value={text} onChangeText={set} maxLength={LIMITS.input} />
    <Action label={t('Answer')} disabled={!online || !text.trim()} work={() => mirror.answerStep(run, step, text)} />
  </Group>
}
