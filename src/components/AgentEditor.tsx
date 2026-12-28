import { useState, type CSSProperties } from 'react'
import { fromServer, t } from '../i18n'
import { type AgentId, agentColors } from '../lib/agents'
import type { Account } from '../lib/useAccounts'
import { useAgentDraft } from '../lib/useAgentDraft'
import { skin } from '../skin'
import type { Status } from '../types'
import { Button } from '../ui/Button'
import { Field } from '../ui/Field'
import { Press } from '../ui/Press'
import { Sheet } from '../ui/Sheet'
import { Switch } from '../ui/Switch'
import { Face } from './Agents'
import { ModelPicker } from './ModelPicker'
import { SaveForm } from './SaveForm'
import { Skills } from './Skills'

type Props = {
  accounts: Account[]
  /** Missing means a new agent. */
  agent?: AgentId
  status: Status
  onStatus(status: Status): void
  onCreated(id: AgentId): void
  onClose(): void
}

/** Creating and editing an agent: look, model and instructions. Built-in ones have a fixed name and look. */
export function AgentEditor({ agent, status, accounts, onStatus, onCreated, onClose }: Props) {
  const { saved, job, setJob, look, change, own, note, ...draft } = useAgentDraft({ agent, status, shape: skin.newShape })
  const [sure, setSure] = useState(false)
  const [skills, setSkills] = useState(saved?.skills ?? [])
  const [error, setError] = useState('')

  async function save(field: (name: string) => string) {
    const { id, status: next } = await draft.save({ think: field('think') === 'on', notes: field('notes'), skills: status.shared && skills })
    onStatus(next)
    if (!agent) onCreated(id)
    onClose()
  }

  async function remove(id: AgentId) {
    if (!sure) return setSure(true)
    try {
      onStatus(await draft.remove(id))
      onClose()
    } catch (reason) {
      setError((reason as Error).message)
    }
  }

  return (
    <Sheet title={agent ? look.name || t('Agent') : t('New agent')} onClose={onClose}>
      <SaveForm
        action={agent ? t('Save') : t('Create agent')}
        onSave={save}
        message={error || (sure ? t('Are you sure? Its chats will go to Meld Bot') : '')}
        extra={
          agent &&
          own && (
            <Button
              kind="quiet"
              size="small"
              danger
              label={sure ? t('Confirm') : t('Remove agent')}
              onPress={() => void remove(agent)}
            />
          )
        }
      >
        {own && (
          <>
            <div className="look">
              <Face look={{ ...look, expression: 'curious' }} size={88} />
              <div className="swatches" role="group" aria-label={t('Color')}>
                {agentColors.map((color, index) => (
                  <Press
                    key={color}
                    label={t('Color {number}', { number: index + 1 })}
                    pressed={look.color === color}
                    style={{ '--tint': color } as CSSProperties}
                    onPress={() => change({ color })}
                  />
                ))}
              </div>
              <div className="shapes" role="group" aria-label={t('Shape')}>
                {skin.shapes.map((shape, index) => (
                  <Press key={shape} label={t('Shape {number}', { number: index + 1 })} pressed={look.shape === shape} onPress={() => change({ shape })}>
                    <Face look={{ shape, color: look.color, expression: 'curious' }} size={34} />
                  </Press>
                ))}
              </div>
            </div>
            <Field
              above
              label={t('Name')}
              value={look.name}
              maxLength={24}
              required
              autoComplete="off"
              placeholder={t('E.g. Spark')}
              onChange={({ target }) => change({ name: target.value })}
            />
            <Field
              above
              label={t('What it helps with')}
              value={look.role}
              maxLength={40}
              required
              autoComplete="off"
              placeholder={t('E.g. Learning languages')}
              onChange={({ target }) => change({ role: target.value })}
            />
          </>
        )}
        <div className="ui-field">
          {t('Model')}
          <ModelPicker status={status} accounts={accounts} value={job} onChange={setJob} />
        </div>
        {note && <p>{fromServer(note)}</p>}
        <Switch
          name="think"
          label={t('Always think longer')}
          note={t('More careful replies, but slower and heavier on the limit')}
          defaultChecked={saved?.think}
        />
        <Field
          above
          multiline
          label={own ? t('How it should work') : t('Custom instructions')}
          name="notes"
          rows={4}
          maxLength={4000}
          defaultValue={saved?.notes}
          placeholder={
            own
              ? t('E.g. Teach me Spanish. Correct my mistakes and explain them in English.')
              : t('E.g. Answer more briefly and call me by my first name.')
          }
        />
        {status.shared && (
          <div className="ui-field">
            {t('Skills')}
            <Skills skills={skills} onChange={setSkills} common={status.shared.skills} />
          </div>
        )}
      </SaveForm>
    </Sheet>
  )
}
