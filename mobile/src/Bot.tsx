import { router } from 'expo-router'
import { useEffect, useState } from 'react'
import { MAX_NOTES } from '../../core/skills'
import { fromServer, t } from '../../src/i18n'
import { LEAD } from '../../src/lib/agents'
import { getMemory, saveAgents, saveMemory, saveShared } from '../../src/lib/api'
import { useAccounts } from '../../src/lib/useAccounts'
import type { Memory, Shared, Status } from '../../src/types'
import { useConversations } from './chats'
import { ModelPicker } from './ModelPicker'
import { Action, Problem } from './Panel'
import { Skills } from './Skills'
import { colors } from './theme'
import { Card } from './ui/Card'
import { Field } from './ui/Field'
import { Icon } from './ui/Icon'
import { Label } from './ui/Label'
import { Row } from './ui/Row'
import { Switch } from './ui/Switch'

/** The settings of the agent. They hold for the main chat, all threads and workflows alike. */
export const botPages = (status: Status) => [
  { id: 'memory', title: t('Memory'), icon: 'memory', shown: true },
  { id: 'instructions', title: t('Instructions'), icon: 'edit', shown: Boolean(status.editable && status.shared) },
  { id: 'skills', title: t('Skills'), icon: 'skill', shown: Boolean(status.editable && status.shared) },
  { id: 'model', title: t('Model'), icon: 'settings', shown: Boolean(status.editable && status.agents[LEAD]) },
].filter(({ shown }) => shown) as { id: string; title: string; icon: 'memory' | 'edit' | 'skill' | 'settings' }[]

export const BotRows = ({ status, onOpen }: { status: Status; onOpen(page: string): void }) => (
  <Card divided>
    {botPages(status).map(({ id, title, icon }) => (
      <Row key={id} size="medium" icon={icon} title={title} trail={<Icon name="chevronRight" size={16} color={colors.muted} />} onPress={() => onOpen(id)} />
    ))}
  </Card>
)

export function BotPage({ page, status }: { page: string; status: Status }) {
  if (page === 'memory') return <MemoryPage />
  if (page === 'model') return <ModelPage status={status} />
  return <SharedPage part={page === 'skills' ? 'skills' : 'notes'} initial={status.shared!} />
}

function MemoryPage() {
  const { connection, online } = useConversations()
  const [memory, setMemory] = useState<Memory>()
  const [text, setText] = useState('')
  const [problem, setProblem] = useState('')
  const show = (next: Memory) => {
    setMemory(next)
    setText(next.text)
    setProblem('')
  }
  useEffect(() => {
    if (!online || memory) return
    let left = false
    getMemory(connection).then((next) => left || show(next), (error: Error) => left || setProblem(error.message))
    return () => {
      left = true
    }
  }, [online, memory, connection])
  if (problem) return <Problem message={problem} />
  if (!memory) return online ? <Label>{t('Loading…')}</Label> : null
  if (!memory.on) return <Label muted>{t('This server has no safe place for memory, so Meld Bot only knows what is said in a chat and in the instructions.')}</Label>
  return <>
    <Label muted>{t('What Meld Bot remembers about you from the main chat and all threads. It keeps this up to date by itself, and you can correct or delete anything.')}</Label>
    <Field above multiline label={t('Memory')} value={text} maxLength={memory.limit} placeholder={t('Nothing yet. It fills up as you talk.')} onChangeText={setText} />
    <Label kind="footnote" muted>{t('{used} of {limit} characters', { used: text.length, limit: memory.limit })}</Label>
    <Action label={t('Save')} disabled={!online || text === memory.text} work={async () => show(await saveMemory(text, memory.text, connection))} />
  </>
}

function SharedPage({ part, initial }: { part: 'notes' | 'skills'; initial: Shared }) {
  const { connection, setStatus, online } = useConversations()
  const [draft, set] = useState(initial)
  const [editingSkill, editing] = useState(false)
  return <>
    <Label muted>{part === 'notes'
      ? t('What Meld Bot keeps to in every chat: how to write, what to avoid, what to always do.')
      : t('Instructions for particular tasks. Meld Bot opens one only when it is needed, or when you call it with / in a message.')}</Label>
    {part === 'notes'
      ? <Field above multiline label={t('Instructions')} value={draft.notes} maxLength={MAX_NOTES} placeholder={t('E.g. My name is Anna. I live in Warsaw. Be brief and avoid jargon.')} onChangeText={notes => set({ ...draft, notes })} />
      : <Skills editing={editing} skills={draft.skills} change={skills => set({ ...draft, skills })} />}
    <Action label={t('Save')} disabled={!online || editingSkill} work={async () => {
      setStatus(await saveShared(draft, connection))
      router.back()
    }} />
  </>
}

function ModelPage({ status }: { status: Status }) {
  const { connection, setStatus, online } = useConversations()
  const { accounts } = useAccounts(status, connection)
  const [saved] = useState(status.agents[LEAD])
  const [job, setJob] = useState({ provider: saved.provider, model: saved.model })
  const [think, setThink] = useState(saved.think ?? false)
  const note = status.providers.find(({ id }) => id === job.provider)?.note
  return <>
    <Label muted>{t('The model that answers in the main chat, in threads and in workflows.')}</Label>
    <ModelPicker status={status} accounts={accounts} value={job} onChange={setJob} />
    {note && <Label kind="footnote" muted>{fromServer(note)}</Label>}
    <Switch label={t('Always think longer')} note={t('More careful replies, but slower and heavier on the limit')} value={think} onChange={setThink} />
    <Action label={t('Save')} disabled={!online} work={async () => {
      setStatus(await saveAgents({ [LEAD]: { ...job, think, rev: saved.rev } }, connection))
      router.back()
    }} />
  </>
}
