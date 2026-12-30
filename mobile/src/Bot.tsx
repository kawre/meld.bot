import { router } from 'expo-router'
import { useState } from 'react'
import { StyleSheet, View } from 'react-native'
import { MAX_NOTES } from '../../core/skills'
import { fade } from '../../src/design/tokens'
import { fromServer, t } from '../../src/i18n'
import { accents, LEAD } from '../../src/lib/agents'
import { saveAgents, saveShared } from '../../src/lib/api'
import { useAccounts } from '../../src/lib/useAccounts'
import { useBotLook } from '../../src/lib/useBotLook'
import { useMemory } from '../../src/lib/useMemory'
import { shapes, styles as looks } from '../../src/skin/bloub/values'
import type { BotLook, Shared, Status } from '../../src/types'
import { Face } from './Face'
import { Facts, Forgotten } from './Facts'
import { ModelPicker } from './ModelPicker'
import { Action, Problem } from './Panel'
import { Skills } from './Skills'
import { useConversations } from './chats'
import { colors } from './theme'
import { Button } from './ui/Button'
import { Card } from './ui/Card'
import { Field } from './ui/Field'
import { Icon } from './ui/Icon'
import { Label } from './ui/Label'
import { Press } from './ui/Press'
import { Row } from './ui/Row'
import { Switch } from './ui/Switch'

/** The settings of the agent. They hold for the main chat, all threads and workflows alike. */
export const botPages = (status: Status) => [
  { id: 'memory', title: t('Memory'), icon: 'memory', shown: true },
  { id: 'appearance', title: t('Appearance'), icon: 'agent', shown: Boolean(status.editable && status.appearance) },
  { id: 'instructions', title: t('Instructions'), icon: 'edit', shown: Boolean(status.editable && status.shared) },
  { id: 'skills', title: t('Skills'), icon: 'skill', shown: Boolean(status.editable && status.shared) },
  { id: 'model', title: t('Model'), icon: 'settings', shown: Boolean(status.editable && status.agents[LEAD]) },
].filter(({ shown }) => shown) as { id: string; title: string; icon: 'agent' | 'memory' | 'edit' | 'skill' | 'settings' }[]

export const BotRows = ({ status, onOpen }: { status: Status; onOpen(page: string): void }) => (
  <Card divided>
    {botPages(status).map(({ id, title, icon }) => (
      <Row key={id} size="medium" icon={icon} title={title} trail={<Icon name="chevronRight" size={16} color={colors.muted} />} onPress={() => onOpen(id)} />
    ))}
  </Card>
)

export function BotPage({ page, status }: { page: string; status: Status }) {
  if (page === 'memory') return <MemoryPage />
  if (page === 'appearance' && status.appearance) return <AppearancePage saved={status.appearance} />
  if (page === 'model') return <ModelPage status={status} />
  return <SharedPage part={page === 'skills' ? 'skills' : 'notes'} initial={status.shared!} />
}

function MemoryPage() {
  const { connection, online, chats } = useConversations()
  const [draft, setDraft] = useState<string>()
  const { memory, error, busy, forgotten, forget, bringBack, save } = useMemory(Boolean(online) && draft === undefined, connection)
  if (!memory) return error ? <Problem message={error} /> : online ? <Label>{t('Loading…')}</Label> : null
  if (!memory.on) return <Label muted>{t('This server has no safe place for memory, so Meld Bot only knows what is said in a chat and in the instructions.')}</Label>
  const text = draft ?? memory.text
  const listed = draft === undefined && memory.facts && memory.facts.length > 0
  return <>
    <Label muted>{t('What Meld Bot remembers about you from the main chat and all threads. It keeps this up to date by itself, and you can correct or delete anything.')}</Label>
    {listed ? <>
      <Facts facts={memory.facts!} chats={chats} busy={busy || !online} onForget={(facts) => void forget(facts)} onSource={(id) => router.navigate({ pathname: '/chat', params: { id } })} />
      <Button kind="raised" icon="edit" label={t('Edit as text')} disabled={!online} onPress={() => setDraft(memory.text)} />
    </> : <>
      <Field above multiline label={t('Memory')} value={text} maxLength={memory.limit} placeholder={t('Nothing yet. It fills up as you talk.')} onChangeText={setDraft} />
      <Label kind="footnote" muted>{t('{used} of {limit} characters', { used: text.length, limit: memory.limit })}</Label>
      <Action label={t('Save')} disabled={!online || text === memory.text} work={async () => {
        await save(text)
        setDraft(undefined)
      }} />
      {memory.facts && draft !== undefined && <Button kind="quiet" label={t('Cancel')} onPress={() => setDraft(undefined)} />}
    </>}
    <Forgotten count={forgotten} busy={busy} onUndo={() => void bringBack()} />
    <Problem message={error} />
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
    <Label muted>{t('The model that answers in the main chat, in threads and in workflows. A chat can also have one of its own.')}</Label>
    <ModelPicker status={status} accounts={accounts} value={job} onChange={setJob} />
    {note && <Label kind="footnote" muted>{fromServer(note)}</Label>}
    <Switch label={t('Always think longer')} note={t('More careful replies, but slower and heavier on the limit')} value={think} onChange={setThink} />
    <Action label={t('Save')} disabled={!online} work={async () => {
      setStatus(await saveAgents({ [LEAD]: { ...job, think, rev: saved.rev } }, connection))
      router.back()
    }} />
  </>
}

function AppearancePage({ saved }: { saved: BotLook }) {
  const { connection, setStatus, online } = useConversations()
  const { look, changed, change, reset, save } = useBotLook(saved)
  return <>
    <View style={styles.preview}>
      <Face look={look} size={96} variant="flat" />
      <Label kind="headline">Meld Bot</Label>
      <Label muted kind="footnote">{t('The same in the main chat and in all threads.')}</Label>
    </View>
    {saved.style && <>
      <Label kind="headline">{t('Style')}</Label>
      <View style={styles.looks}>
        {looks.map(({ id, name }) => (
          <Press key={id} label={t(name)} selected={id === look.style} onPress={() => change({ style: id })}
            style={[styles.look, id === look.style && { backgroundColor: fade(look.color, 0.2), borderColor: look.color }]}>
            <Face look={{ ...look, style: id }} size={52} variant="flat" />
            <Label kind="footnote" muted={id !== look.style}>{t(name)}</Label>
          </Press>
        ))}
      </View>
    </>}
    <Label kind="headline">{t('Color')}</Label>
    <View style={styles.choices}>
      {accents.map((color, i) => (
        <Press key={color} label={t('Color {number}', { number: i + 1 })} selected={color === look.color} onPress={() => change({ color })}
          style={[styles.ring, { borderColor: color === look.color ? color : 'transparent' }]}>
          <View style={[styles.tone, { backgroundColor: color }]} />
        </Press>
      ))}
    </View>
    <Label kind="headline">{t('Shape')}</Label>
    <View style={styles.choices}>
      {shapes.map((shape, i) => (
        <Press key={shape} label={t('Shape {number}', { number: i + 1 })} selected={shape === look.shape} onPress={() => change({ shape })}
          style={[styles.cell, shape === look.shape && { backgroundColor: fade(look.color, 0.2), borderColor: look.color }]}>
          <Face look={{ ...look, shape }} size={34} variant="flat" />
        </Press>
      ))}
    </View>
    <Action label={t('Save')} disabled={!online || !changed} work={async () => {
      setStatus(await save(connection))
      router.back()
    }} />
    <Button kind="quiet" label={t('Restore default')} onPress={reset} />
  </>
}

const styles = StyleSheet.create({
  preview: { alignItems: 'center', gap: 6 },
  looks: { flexDirection: 'row', gap: 6 },
  look: { flex: 1, alignItems: 'center', gap: 4, paddingVertical: 8, borderRadius: 14, borderWidth: 1.5, borderColor: 'transparent' },
  choices: { flexDirection: 'row', flexWrap: 'wrap', gap: 4 },
  ring: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center', borderRadius: 18, borderWidth: 2 },
  tone: { width: 26, height: 26, borderRadius: 13 },
  cell: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 12, borderWidth: 1.5, borderColor: 'transparent' },
})
