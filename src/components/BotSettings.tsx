import { type CSSProperties, useState } from 'react'
import { MAX_NOTES } from '../../core/skills.js'
import { fromServer, t } from '../i18n'
import { accents, LEAD } from '../lib/agents'
import { saveAgents, saveShared } from '../lib/api'
import type { Account } from '../lib/useAccounts'
import { useBotLook } from '../lib/useBotLook'
import { useMemory } from '../lib/useMemory'
import { skin } from '../skin'
import type { BotLook, Chat, Shared, Status } from '../types'
import { Button } from '../ui/Button'
import { Field } from '../ui/Field'
import { Press } from '../ui/Press'
import { Spinner } from '../ui/Spinner'
import { Switch } from '../ui/Switch'
import { Face } from './Agents'
import { Facts, Forgotten, type OnSource } from './Facts'
import { ModelPicker } from './ModelPicker'
import { type Page, Pages } from './Pages'
import { SaveForm } from './SaveForm'
import { Skills } from './Skills'

export type BotPage = 'memory' | 'appearance' | 'instructions' | 'skills' | 'model'

type Props = { page: BotPage; status: Status; online: boolean; accounts: Account[]; chats: Chat[]; onSource: OnSource; onStatus(status: Status): void; onClose(): void }

/** Everything about the agent in one place. It holds for the main chat, all threads and workflows alike. */
export function BotSettings({ page, status, online, accounts, chats, onSource, onStatus, onClose }: Props) {
  const { appearance } = status
  const draft = useShared(status.shared, onStatus)
  const offline = !online && <p>{t('No connection to the server. Changes cannot be saved now.')}</p>
  const pages: Page<BotPage>[] = [
    { id: 'memory', label: t('Memory'), icon: 'memory', content: (shown) => <MemoryPage online={online} shown={shown} chats={chats} onSource={onSource} /> },
    ...(status.editable && appearance ? [{ id: 'appearance' as const, label: t('Appearance'), icon: 'agent' as const, content: () => (
      <AppearancePage saved={appearance} online={online} onStatus={onStatus} />
    ) }] : []),
    ...(status.editable && draft.shared ? [
      { id: 'instructions' as const, label: t('Instructions'), icon: 'edit' as const, content: () => (
        <SaveForm action={t('Save')} disabled={!online} onSave={draft.save}>
          {offline}
          <p>{t('What Meld Bot keeps to in every chat: how to write, what to avoid, what to always do.')}</p>
          <Field
            multiline
            label={t('Instructions')}
            rows={9}
            maxLength={MAX_NOTES}
            value={draft.notes}
            onChange={({ target }) => draft.setNotes(target.value)}
            placeholder={t('E.g. My name is Anna. I live in Warsaw. Be brief and avoid jargon.')}
          />
        </SaveForm>
      ) },
      { id: 'skills' as const, label: t('Skills'), icon: 'skill' as const, content: () => (
        <SaveForm action={t('Save')} disabled={!online} onSave={draft.save}>
          {offline}
          <p>{t('Instructions for particular tasks. Meld Bot opens one only when it is needed, or when you call it with / in a message.')}</p>
          <Skills skills={draft.skills} onChange={draft.setSkills} />
        </SaveForm>
      ) },
    ] : []),
    ...(status.editable ? [{ id: 'model' as const, label: t('Model'), icon: 'settings' as const, content: () => <ModelPage status={status} online={online} accounts={accounts} onStatus={onStatus} /> }] : []),
  ]
  return <Pages title="Meld Bot" page={page} pages={pages} onClose={onClose} />
}

/** Instructions and skills are saved together, so both pages work on one draft. */
function useShared(shared: Shared | undefined, onStatus: (status: Status) => void) {
  // The version the draft is based on, so a later change on another device is not silently overwritten.
  const [seen, setSeen] = useState(shared)
  const [notes, setNotes] = useState(shared?.notes ?? '')
  const [skills, setSkills] = useState(shared?.skills ?? [])
  function start(next: Shared) {
    setSeen(next)
    setNotes(next.notes)
    setSkills(next.skills)
  }
  // An untouched draft follows the server.
  if (shared && shared.rev > (seen?.rev ?? -1) && notes === (seen?.notes ?? '') && skills === (seen?.skills ?? skills)) start(shared)
  return {
    shared, notes, setNotes, skills, setSkills,
    async save() {
      const status = await saveShared({ notes, skills, rev: seen!.rev })
      onStatus(status)
      start(status.shared!)
    },
  }
}

function MemoryPage({ online, shown, chats, onSource }: { online: boolean; shown: boolean; chats: Chat[]; onSource: OnSource }) {
  const [draft, setDraft] = useState<string>()
  const { memory, error, busy, forgotten, forget, bringBack, save } = useMemory(online && shown && draft === undefined)
  const offline = !online && <p>{t('No connection to the server. Changes cannot be saved now.')}</p>

  if (!memory || !memory.on) {
    return (
      <div className="ui-sheet-content">
        {error ? <p className="error" role="alert">{error}</p>
          : memory ? <p>{t('This server has no safe place for memory, so Meld Bot only knows what is said in a chat and in the instructions.')}</p>
            : online ? <div className="loading"><Spinner label={t('Loading…')} /></div> : offline}
      </div>
    )
  }
  const about = <p>{t('What Meld Bot remembers about you from the main chat and all threads. It keeps this up to date by itself, and you can correct or delete anything.')}</p>
  if (draft === undefined && memory.facts && memory.facts.length > 0) {
    return (
      <div className="ui-sheet-form">
        <div className="ui-sheet-content">
          {offline}
          {about}
          <Facts facts={memory.facts} chats={chats} busy={busy || !online} onForget={(facts) => void forget(facts)} onSource={onSource} />
        </div>
        <Forgotten count={forgotten} busy={busy} onUndo={() => void bringBack()} />
        {error && <p className="ui-sheet-message error" role="alert">{error}</p>}
        <div className="ui-sheet-actions"><Button kind="soft" icon="edit" label={t('Edit as text')} disabled={!online} onPress={() => setDraft(memory.text)} /></div>
      </div>
    )
  }
  const text = draft ?? memory.text
  return (
    <SaveForm
      action={t('Save')}
      disabled={!online}
      extra={memory.facts && draft !== undefined && <Button kind="quiet" label={t('Cancel')} onPress={() => setDraft(undefined)} />}
      onSave={async () => {
        await save(text)
        setDraft(undefined)
      }}
    >
      {offline}
      {about}
      <Field
        multiline
        label={t('Memory')}
        rows={10}
        maxLength={memory.limit}
        value={text}
        onChange={({ target }) => setDraft(target.value)}
        placeholder={t('Nothing yet. It fills up as you talk.')}
      />
      <small className="memory-size">{t('{used} of {limit} characters', { used: text.length, limit: memory.limit })}</small>
      {forgotten !== undefined && <Forgotten count={forgotten} busy={busy} onUndo={() => void bringBack()} />}
    </SaveForm>
  )
}

function ModelPage({ status, online, accounts, onStatus }: { status: Status; online: boolean; accounts: Account[]; onStatus(status: Status): void }) {
  const saved = status.agents[LEAD]
  // The version from when the page was opened: a change on another device rejects the save instead of being lost.
  const [seen, setSeen] = useState(saved)
  const [job, setJob] = useState({ provider: saved.provider, model: saved.model })
  const note = status.providers.find(({ id }) => id === job.provider)?.note
  return (
    <SaveForm action={t('Save')} disabled={!online} onSave={async (field) => {
      const next = await saveAgents({ [LEAD]: { ...job, think: field('think') === 'on', rev: seen.rev } })
      onStatus(next)
      setSeen(next.agents[LEAD])
    }}>
      <p>{t('The model that answers in the main chat, in threads and in workflows. A chat can also have one of its own.')}</p>
      <div className="ui-field">
        {t('Model')}
        <ModelPicker status={status} accounts={accounts} value={job} onChange={setJob} />
      </div>
      {note && <p>{fromServer(note)}</p>}
      <Switch name="think" label={t('Always think longer')} note={t('More careful replies, but slower and heavier on the limit')} defaultChecked={saved.think} />
    </SaveForm>
  )
}

function AppearancePage({ saved, online, onStatus }: { saved: BotLook; online: boolean; onStatus(status: Status): void }) {
  const { look, changed, change, reset, save } = useBotLook(saved)
  return (
    <SaveForm action={t('Save')} disabled={!online || !changed} onSave={async () => onStatus(await save())}
      extra={<Button kind="quiet" label={t('Restore default')} onPress={reset} />}>
      {!online && <p>{t('No connection to the server. Changes cannot be saved now.')}</p>}
      <div className="bot-preview">
        <Face look={look} size={96} />
        <strong>Meld Bot</strong>
        <span>{t('The same in the main chat and in all threads.')}</span>
      </div>
      <div className="bot-picker" style={{ '--tone': look.color } as CSSProperties}>
        {saved.style && skin.styles.length > 1 && <>
          <strong>{t('Style')}</strong>
          <div className="look-styles" role="group" aria-label={t('Style')}>
            {skin.styles.map(({ id, name }) => (
              <Press key={id} pressed={look.style === id} onPress={() => change({ style: id })}>
                <Face look={{ ...look, style: id }} size={52} />
                {t(name)}
              </Press>
            ))}
          </div>
        </>}
        <strong>{t('Color')}</strong>
        <div className="look-tones" role="group" aria-label={t('Color')}>
          {accents.map((color, i) => (
            <Press key={color} label={t('Color {number}', { number: i + 1 })} pressed={look.color === color}
              style={{ '--tone': color } as CSSProperties} onPress={() => change({ color })} />
          ))}
        </div>
        <strong>{t('Shape')}</strong>
        <div className="look-icons" role="group" aria-label={t('Shape')}>
          {skin.shapes.map((shape, i) => (
            <Press key={shape} label={t('Shape {number}', { number: i + 1 })} pressed={look.shape === shape} onPress={() => change({ shape })}>
              <Face look={{ ...look, shape }} size={34} />
            </Press>
          ))}
        </div>
      </div>
    </SaveForm>
  )
}
